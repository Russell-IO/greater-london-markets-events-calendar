import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createCutoverStore,STATE_BRANCH,STATE_PATH,InvalidCutoverLedgerError} from "../scripts/ci/cutoverStore.js";
import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
const initial=newLedger,transition=nextLedger;
const event={type:"blocked",runId:"123",at:"2027-01-01T00:00:00.000Z"};
const digest=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const file=ledger=>{
 const b=Buffer.from(JSON.stringify(ledger,null,2)+"\n");
 return {type:"file",path:STATE_PATH,encoding:"base64",content:b.toString("base64"),size:b.length,sha:digest(b)};
};
function fake(mode="normal",drillBranch=null){
 let stored=file(initial()),prior=null,lag=0;
 const delays=[];
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url,method:options.method,body:options.body?JSON.parse(options.body):null});
  const reply=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
  if(options.method==="GET"){
   if(mode==="missing")return reply(404,{});
   if(mode==="invalid-response")return {ok:true,status:200,json:async()=>{throw new Error("private detail");}};
   if(mode==="invalid-json"){const bytes=Buffer.from("not JSON");return reply(200,{...stored,content:bytes.toString("base64"),size:bytes.length,sha:digest(bytes)});}
   if(mode==="missing-sha")return reply(200,{...stored,sha:undefined});
   if(mode==="corrupt")return reply(200,{...stored,sha:"a".repeat(40)});
   if(lag>0){lag--;return reply(200,prior);}
   return reply(200,stored);
  }
  const body=JSON.parse(options.body);
  if(mode==="conflict"||body.sha!==stored.sha)return reply(409,{});
  const bytes=Buffer.from(body.content,"base64");
  if(mode==="lagged-lost-response"){prior=stored;lag=2;}
  if(mode!=="no-write")stored={...stored,sha:digest(bytes),content:body.content,size:bytes.length};
  if(mode==="lost-response"||mode==="lagged-lost-response")throw new Error("secret transport detail");
  return reply(200,{});
 };
 return {store:createCutoverStore({token:"test",fetchImpl,drillBranch,delay:async ms=>{delays.push(ms);}}),calls,delays};
}
test("advance exact prior blob and read back committed state on dedicated branch",async()=>{
 const {store,calls}=fake(),before=await store.read();
 const result=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition});
 expect(result.ledger).toEqual(nextLedger(initial(),event,0));
 expect(result.reconciled).toBe(false);
 const write=calls.find(c=>c.method==="PUT");
 expect(write.body).toMatchObject({branch:STATE_BRANCH,sha:before.blobSha});
 expect(write.url).toContain("/contents/"+STATE_PATH);
 expect(calls.at(-1).method).toBe("GET");
});
test.each(["missing","corrupt"])("fails closed on %s ledger; never creates replacement",async mode=>{
 const {store,calls}=fake(mode);
 await expect(store.read()).rejects.toThrow(mode==="missing"?"HTTP 404":"integrity");
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test("stale revision or blob rejects before PUT",async()=>{
 const {store,calls}=fake(),before=await store.read();
 await expect(store.advance({expectedBlobSha:before.blobSha,expectedRevision:1,event,transition})).rejects.toThrow("Stale");
 await expect(store.advance({expectedBlobSha:"a".repeat(40),expectedRevision:0,event,transition})).rejects.toThrow("Stale");
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test("lost response reconciles exact intended bytes, without second PUT",async()=>{
 const {store,calls}=fake("lost-response"),before=await store.read();
 const result=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition});
 expect(result.reconciled).toBe(true);
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
});
test.each([["conflict","HTTP 409"],["no-write","readback mismatch"]])("reject %s without blind retries",async(mode,error)=>{
 const {store,calls}=fake(mode),before=await store.read();
 await expect(store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition})).rejects.toThrow(error);
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
});
test("invalid revision transition cannot write",async()=>{
 const {store,calls}=fake(),before=await store.read();
 await expect(store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition:l=>l})).rejects.toThrow("exactly one revision");
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});

test.each([["invalid-response","invalid response"],["invalid-json","Invalid ledger JSON"],["missing-sha","Invalid ledger file response"]])("reject %s before any write",async(mode,message)=>{
 const {store,calls}=fake(mode);await expect(store.read()).rejects.toThrow(message);
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test("reject missing expected identity and invalid store configuration",async()=>{
 const {store,calls}=fake();
 await expect(store.advance({expectedRevision:0,event,transition})).rejects.toThrow("Missing expected ledger identity");
 expect(calls).toHaveLength(0);
 expect(()=>createCutoverStore({token:"",fetchImpl:async()=>{}})).toThrow("Missing release storage credential");
 expect(()=>createCutoverStore({token:"test",fetchImpl:null})).toThrow("Missing transport");
 for(const branch of ["main",STATE_BRANCH,"ops/cutover-storage-drill-0-1","ops/cutover-storage-drill-1-1/other"])expect(()=>createCutoverStore({token:"test",fetchImpl:async()=>{},drillBranch:branch})).toThrow("Invalid isolated drill branch");
});
test("isolated drill uses only its dedicated branch",async()=>{
 const branch="ops/cutover-storage-drill-123-1",{store,calls}=fake("normal",branch),before=await store.read();
 await store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition});
 expect(calls.filter(c=>c.method==="GET").every(c=>c.url.endsWith("?ref="+encodeURIComponent(branch)))).toBe(true);
 expect(calls.find(c=>c.method==="PUT").body.branch).toBe(branch);
});
test("default fetch transport can be constructed explicitly without network requests",()=>{
 const previous=globalThis.fetch;
 try{globalThis.fetch=async()=>{throw new Error("unexpected request");};expect(typeof createCutoverStore({token:"test"}).read).toBe("function");}
 finally{if(previous===undefined)delete globalThis.fetch;else globalThis.fetch=previous;}
});

test("reject a different coherent transition before writing",async()=>{
 const {store,calls}=fake(),before=await store.read();
 await expect(store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition:l=>nextLedger(l,{...event,type:"premerge-failed"},0)})).rejects.toThrow("preserve the exact prior history");
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test("competing writers cannot overwrite a different successful transition",async()=>{
 const {store,calls}=fake(),before=await store.read();
 const first={expectedBlobSha:before.blobSha,expectedRevision:0,event,transition};
 const second={...first,event:{...event,type:"premerge-failed"}};
 const results=await Promise.allSettled([store.advance(first),store.advance(second)]);
 expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 expect(results.filter(x=>x.status==="rejected")).toHaveLength(1);
 const after=await store.read();
 expect(after.ledger.revision).toBe(1);
 expect(["blocked","premerge-failed"]).toContain(after.ledger.state);
 expect(calls.filter(c=>c.method==="PUT").length).toBeLessThanOrEqual(2);
});

test("reject in-place mutation of existing coherent history",async()=>{
 const {store,calls}=fake(),before=await store.read();
 const first=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition});
 const notify={...event,type:"notification-failed"};
 await expect(store.advance({expectedBlobSha:first.blobSha,expectedRevision:1,event:notify,transition:l=>{l.history[0].runId="456";l.lastRun="456";return nextLedger(l,notify,1);}})).rejects.toThrow("preserve the exact prior history");
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
});

test("reconcile lost successful write after two stale reads without retrying PUT",async()=>{
 const {store,calls,delays}=fake("lagged-lost-response"),before=await store.read();
 const result=await store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition});
 expect(result.reconciled).toBe(true);
 expect(result.ledger.revision).toBe(1);
 expect(delays).toEqual([250,500]);
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
});
test("bound stale read retries and preserve original write failure",async()=>{
 const {store,calls,delays}=fake("conflict"),before=await store.read();
 await expect(store.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event,transition})).rejects.toThrow("HTTP 409");
 expect(delays).toEqual([250,500,1000,2000,4000]);
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
});

test.each(["corrupt","invalid-json","missing-sha"])("classifies retrieved invalid ledger %s",async mode=>{
 const {store}=fake(mode);
 await expect(store.read()).rejects.toBeInstanceOf(InvalidCutoverLedgerError);
});
test.each(["missing","invalid-response"])("does not classify unavailable evidence %s as corrupt",async mode=>{
 const {store}=fake(mode);
 await expect(store.read()).rejects.not.toBeInstanceOf(InvalidCutoverLedgerError);
});
