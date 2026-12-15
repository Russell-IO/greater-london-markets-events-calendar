import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createVerificationJournal,verificationRequest} from "../scripts/ci/cutoverVerificationJournal.js";
import {createDurableVerificationCollector} from "../scripts/ci/cutoverDurableVerification.js";
const workflowSha="a".repeat(40),at="2027-01-01T00:00:00.000Z",clock=()=>Date.parse(at);
const input={kind:"production",workflowSha,revision:2,attempt:1,preview:null};
const id=verificationRequest(input).requestId;
function fixture({lostWrite=false}={}){
 const entries=new Map(),calls=[];let lose=lostWrite;
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/contents/")[1].split("?")[0],body=opts.body?JSON.parse(opts.body):null;
  calls.push({method:opts.method,path,body,url});
  const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
  if(opts.method==="GET")return entries.has(path)?reply(entries.get(path)):reply({},404);
  const prior=entries.get(path);
  if(prior?.sha!==body.sha)return reply({},409);
  const bytes=Buffer.from(body.content,"base64"),sha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  entries.set(path,{type:"file",path,encoding:"base64",content:body.content,size:bytes.length,sha});
  if(lose){lose=false;throw Error("response lost");}
  return reply({});
 };
 const journal=createVerificationJournal({token:"test",fetchImpl,delay:async()=>{}});
 return {journal,entries,calls};
}
test("reserve and record run idempotently, never overwrite an existing reservation",async()=>{
 const f=fixture();
 expect((await f.journal.reserve(input,at)).created).toBe(true);
 expect((await f.journal.reserve(input,at)).created).toBe(false);
 expect((await f.journal.recordRun(id,17)).runId).toBe(17);
 expect((await f.journal.recordRun(id,17)).runId).toBe(17);
 await expect(f.journal.recordRun(id,18)).rejects.toThrow("Conflicting");
 expect(f.calls.filter(c=>c.method==="PUT")).toHaveLength(2);
 expect(f.calls.filter(c=>c.method==="PUT").every(c=>c.body.branch==="ops/calendar-2027-cutover-state")).toBe(true);
});
test("lost write acknowledgement does not authorize dispatch",async()=>{
 const f=fixture({lostWrite:true});
 expect((await f.journal.reserve(input,at)).created).toBe(false);
 expect((await f.journal.read(id)).record.runId).toBeNull();
});
test("serialize concurrent reservations and distinguish revision and attempt",async()=>{
 const f=fixture();
 expect((await Promise.all([f.journal.reserve(input,at),f.journal.reserve(input,at)])).map(x=>x.created)).toEqual([true,false]);
 expect(verificationRequest({...input,attempt:2}).requestId).not.toBe(id);
 expect(verificationRequest({...input,revision:3}).requestId).not.toBe(id);
 expect(()=>verificationRequest({...input,preview:{url:"https://example.com"}})).toThrow();
});
function collectorFixture({lostDispatch=false,missing=false,lostWrite=false}={}){
 const f=fixture({lostWrite}),calls=[];let remote=null;
 const dispatcher={
  dispatch:async t=>{calls.push("dispatch");remote={...t,runId:17,notBefore:at};if(lostDispatch)throw Error("lost");return remote;},
  recover:async t=>{calls.push("recover");expect(t.actorId).toBe(42);return missing?null:remote;},
  wait:async t=>{calls.push("wait");expect(t.runId).toBe(17);expect((await f.journal.read(id)).record.runId).toBe(17);}
 };
 const reader={read:async t=>{calls.push("read");return {evidence:{runId:t.runId}};}};
 const make=()=>createDurableVerificationCollector({journal:f.journal,dispatcher,reader,actorId:42,revision:2,attempt:1,clock});
 return {...f,make,calls};
}
test.each([false,true])("recover same remote run on restart, even after lost dispatch response: %s",async lostDispatch=>{
 const f=collectorFixture({lostDispatch});
 expect(await f.make()("production",workflowSha,null,1000)).toEqual({evidence:{runId:17}});
 expect(await f.make()("production",workflowSha,null,1000)).toEqual({evidence:{runId:17}});
 expect(f.calls.filter(c=>c==="dispatch")).toHaveLength(1);
});
test("uncertain reservation never triggers another dispatch",async()=>{
 const f=collectorFixture({lostWrite:true,missing:true});
 await expect(f.make()("production",workflowSha,null,1000)).rejects.toThrow("dispatch uncertain");
 expect(f.calls).toEqual(["recover"]);
 await expect(f.make()("production",workflowSha,null,1000)).rejects.toThrow("dispatch uncertain");
 expect(f.calls).toEqual(["recover","recover"]);
});

test("verification journal accepts only a uniquely named isolated drill branch",async()=>{
 const calls=[];
 const journal=createVerificationJournal({token:"test",drillBranch:"ops/cutover-verification-drill-123-1",fetchImpl:async(url,opts)=>{
  calls.push({url,method:opts.method});return {ok:false,status:404};
 }});
 expect(await journal.read(id)).toBeNull();
 expect(new URL(calls[0].url).searchParams.get("ref")).toBe("ops/cutover-verification-drill-123-1");
 for(const drillBranch of ["main","ops/calendar-2027-cutover-state","ops/cutover-verification-drill-0-1","ops/cutover-verification-drill-123-1/extra"])
  expect(()=>createVerificationJournal({token:"test",drillBranch})).toThrow("Invalid isolated");
});
