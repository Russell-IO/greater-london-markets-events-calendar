/** @jest-environment node */
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createSharedMonitoringStore,newSharedMonitoringState,MONITORING_STATE_BRANCH} from "../scripts/evidence/sourceMonitoringSharedStore.js";
const digest=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const at="2026-12-23T12:00:00.000Z";
const event={reviewId:"monitoring-review:"+"a".repeat(64),at,type:"reserve",value:"b".repeat(64)};
const file=(kind,state)=>{
 const b=Buffer.from(JSON.stringify(state)+"\n");
 return {type:"file",path:"source-monitoring-state/"+kind+".json",encoding:"base64",content:b.toString("base64"),size:b.length,sha:digest(b)};
};
function fixture({kind="reviews",mode="normal",drillBranch=null}={}){
 let stored=file(kind,newSharedMonitoringState(kind)),prior,lag=0;
 const calls=[],delays=[];
 const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
 const fetchImpl=async(url,opts)=>{
  const body=opts.body?JSON.parse(opts.body):null;
  calls.push({url,method:opts.method,body});
  if(opts.method==="GET"){
   if(mode==="missing")return reply(404,{});
   if(mode==="corrupt")return reply(200,{...stored,sha:"0".repeat(40)});
   if(mode==="wrong-path")return reply(200,{...stored,path:"cutover-state/2027.json"});
   if(lag>0){lag--;return reply(200,prior);}
   return reply(200,stored);
  }
  if(body.sha!==stored.sha||mode==="conflict")return reply(409,{});
  if(mode==="lost"){prior=stored;lag=2;}
  if(mode!=="no-write"){
   const bytes=Buffer.from(body.content,"base64");
   stored={...stored,content:body.content,size:bytes.length,sha:digest(bytes)};
  }
  if(mode==="lost")throw Error("private detail");
  return reply(200,{});
 };
 const options={kind,token:"synthetic-token",drillBranch,fetchImpl,delay:async ms=>{delays.push(ms);}};
 return {store:createSharedMonitoringStore(options),options,calls,delays};
}
const advance=(store,before,e=event)=>store.advance({expectedBlobSha:before.blobSha,expectedRevision:before.state.journal.revision,event:e});
test("writes only the isolated branch and exact canonical review transition",async()=>{
 const {store,options,calls}=fixture();
 const before=await store.read(),after=await advance(store,before);
 expect(after.state.journal.events).toEqual([event]);
 expect(after.state.mutationId).toMatch(/^[a-f0-9-]{36}$/);
 expect(calls.find(c=>c.method==="PUT").body).toMatchObject({branch:MONITORING_STATE_BRANCH,sha:before.blobSha});
 expect(calls.every(c=>c.url.includes("/contents/source-monitoring-state/reviews.json"))).toBe(true);
 expect((await createSharedMonitoringStore(options).read()).state).toEqual(after.state);
});
test("run journal uses existing replay rules and isolated drill namespace",async()=>{
 const branch="ops/source-monitoring-storage-drill-123-1",{store,calls}=fixture({kind:"runs",drillBranch:branch});
 const before=await store.read();
 const e={type:"run-started",runId:"fixture",at:Date.parse(at),decisions:[]};
 expect((await advance(store,before,e)).state.journal.events).toEqual([e]);
 expect(calls.find(c=>c.method==="PUT").body.branch).toBe(branch);
 expect(calls.filter(c=>c.method==="GET").every(c=>c.url.endsWith("?ref="+encodeURIComponent(branch)))).toBe(true);
});
test("lost successful response reconciles exact mutation after bounded reads, never a second PUT",async()=>{
 const {store,calls,delays}=fixture({mode:"lost"}),before=await store.read();
 expect((await advance(store,before)).reconciled).toBe(true);
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
 expect(delays).toEqual([250,500]);
});
test.each(["missing","corrupt","wrong-path"])("invalid or missing state (%s) never initializes or writes",async mode=>{
 const {store,calls}=fixture({mode});
 await expect(store.read()).rejects.toThrow();
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test.each(["conflict","no-write"])("unconfirmed write (%s) never blindly retries",async mode=>{
 const {store,calls,delays}=fixture({mode}),before=await store.read();
 await expect(advance(store,before)).rejects.toThrow("unconfirmed");
 expect(calls.filter(c=>c.method==="PUT")).toHaveLength(1);
 expect(delays).toEqual([250,500,1000,2000]);
});
test("stale or invalid transition cannot write",async()=>{
 const {store,calls}=fixture(),before=await store.read();
 await expect(advance(store,{...before,blobSha:"0".repeat(40)})).rejects.toThrow("Stale");
 await expect(advance(store,before,{...event,type:"accepted"})).rejects.toThrow("Unknown");
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test("even identical concurrent transitions have exactly one confirmed writer",async()=>{
 const {store,options,calls}=fixture(),before=await store.read();
 const other=createSharedMonitoringStore(options);
 const results=await Promise.allSettled([advance(store,before),advance(other,before)]);
 expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
 expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
 expect((await store.read()).state.journal.revision).toBe(1);
 expect(calls.filter(c=>c.method==="PUT").length).toBeLessThanOrEqual(2);
});
test("reject cutover, main and arbitrary file or branch scopes",()=>{
 const {options}=fixture();
 for(const drillBranch of ["main","ops/calendar-2027-cutover-state",MONITORING_STATE_BRANCH,"ops/source-monitoring-storage-drill-1-1/other"])expect(()=>createSharedMonitoringStore({...options,drillBranch})).toThrow("branch");
 expect(()=>createSharedMonitoringStore({...options,kind:"../cutover-state/2027"})).toThrow("kind");
});
