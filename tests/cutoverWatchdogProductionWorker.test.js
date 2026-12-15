import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {newLedger} from "../scripts/ci/cutoverLedger.js";
import worker,{createProductionWorkerTick} from "../scripts/ci/cutoverWatchdogProductionWorker.js";
const health="https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc",heartbeat="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc";
const env={CUTOVER_WATCHDOG_EXPECTED:"calendar-2027",CUTOVER_WATCHDOG_READ_TOKEN:"test-github",CUTOVER_WATCHDOG_HEALTH_URL:health,CUTOVER_WATCHDOG_HEARTBEAT_URL:heartbeat};
const clock=()=>Date.parse("2027-01-01T00:31:00Z");
function fixture(){
 const bytes=Buffer.from(JSON.stringify(newLedger()));
 const ledger={type:"file",path:"cutover-state/2027.json",encoding:"base64",size:bytes.length,content:bytes.toString("base64"),sha:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")};
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  let data={};
  if(url.includes("/contents/"))data=ledger;
  if(url.includes("/actions/workflows/"))data={total_count:0,workflow_runs:[]};
  if(url==="https://example.com/incidents")data={accepted:true,key:JSON.parse(options.body).key};
  return {status:200,ok:true,json:async()=>data};
 };
 return {calls,fetchImpl};
}
test.each([undefined,"unapproved","other"])("reject implicit delivery selection %s",mode=>{
 const f=fixture();
 expect(()=>createProductionWorkerTick({env:{...env,CUTOVER_WATCHDOG_DELIVERY_MODE:mode},fetchImpl:f.fetchImpl,clock})).toThrow("not approved");
 expect(f.calls).toHaveLength(0);
});
test("explicit transition-only mode uses only existing two signal checks",async()=>{
 const f=fixture();
 await expect(createProductionWorkerTick({env:{...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"approved-transition-only"},fetchImpl:f.fetchImpl,clock})()).resolves.toEqual({status:"alert",reason:"scheduled-run-missed"});
 expect(f.calls.filter(c=>c.options.method==="POST").map(c=>c.url)).toEqual([health+"/fail",heartbeat]);
});
test("durable gateway mode requires configuration and separates credentials",async()=>{
 const f=fixture(),e={...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"durable-incident-gateway"};
 expect(()=>createProductionWorkerTick({env:e,fetchImpl:f.fetchImpl,clock})).toThrow("gateway URL");
 expect(f.calls).toHaveLength(0);
 await createProductionWorkerTick({env:{...e,CUTOVER_WATCHDOG_EMAIL_ENDPOINT:"https://example.com/incidents",CUTOVER_WATCHDOG_EMAIL_TOKEN:"test-gateway",CUTOVER_WATCHDOG_EMAIL_RECIPIENT:"owner@example.com"},fetchImpl:f.fetchImpl,clock})();
 const posts=f.calls.filter(c=>c.options.method==="POST");
 expect(posts.map(c=>c.url)).toEqual([health+"/fail","https://example.com/incidents",heartbeat]);
 expect(posts[1].options.headers.Authorization).toBe("Bearer test-gateway");
 expect(JSON.stringify(posts)).not.toContain("test-github");
 expect(posts[0].options.headers.Authorization).toBeUndefined();
 expect(posts[2].options.headers.Authorization).toBeUndefined();
});
test("scheduled handler rejects other schedules and sanitizes startup failure",async()=>{
 await expect(worker.scheduled({cron:"* * * * *"},env)).rejects.toThrow("Unexpected production watchdog schedule");
 await expect(worker.scheduled({cron:"*/5 * * * *"},env)).rejects.toThrow("Production watchdog tick failed");
 expect(worker.fetch).toBeUndefined();
});

test.each([
 ["CUTOVER_WATCHDOG_READ_TOKEN","","Missing watchdog read configuration"],
 ["CUTOVER_WATCHDOG_HEARTBEAT_URL","secret-invalid-heartbeat","Invalid managed heartbeat check configuration"],
 ["CUTOVER_WATCHDOG_HEALTH_URL","secret-invalid-health","Invalid managed health check configuration"],
 ["CUTOVER_WATCHDOG_HEALTH_URL",heartbeat,"Managed checks must be separate"]
])("scheduled configuration diagnostics identify %s without leaking its value",async(binding,value,reason)=>{
 const e={...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"approved-transition-only",[binding]:value};
 const originalFetch=globalThis.fetch;
 const f=fixture();
 try{
  globalThis.fetch=f.fetchImpl;
  await expect(worker.scheduled({cron:"*/5 * * * *"},e)).rejects.toThrow("Production watchdog tick failed: "+reason);
  expect(f.calls).toHaveLength(0);
 }finally{
  if(originalFetch===undefined)delete globalThis.fetch;
  else globalThis.fetch=originalFetch;
 }
});
test("scheduled handler identifies rejected health and heartbeat signals without logging response bodies",async()=>{
 const old=globalThis.fetch;
 try{
  for(const endpoint of [health,heartbeat]){
   const f=fixture();
   globalThis.fetch=async(url,opts)=>url===endpoint?{status:503,ok:false}:f.fetchImpl(url,opts);
   await expect(worker.scheduled({cron:"*/5 * * * *"},{...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"approved-transition-only"})).rejects.toThrow("Production watchdog tick failed: Managed "+(endpoint===health?"health":"heartbeat")+" signal not acknowledged");
  }
 }finally{globalThis.fetch=old;}
});

test.each([
 [true,true,"ledger-canonical-revision-zero","execution-workflow-read-verified"],
 [false,true,"ledger-unverified","execution-workflow-read-verified"],
 [true,false,"ledger-canonical-revision-zero","execution-workflow-read-unverified"],
 [false,false,"ledger-unverified","execution-workflow-read-unverified"]
])("pre-window read evidence reflects actual validated reads: %s %s",async(ledgerOk,runsOk,ledgerExpected,runsExpected)=>{
 const f=fixture(),evidence=[];
 const fetchImpl=async(url,options)=>{
  if((!ledgerOk&&url.includes("/contents/"))||(!runsOk&&url.includes("/actions/workflows/")))
   return {status:403,ok:false,json:async()=>({secret:"do-not-log"})};
  return f.fetchImpl(url,options);
 };
 const tick=createProductionWorkerTick({env:{...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"approved-transition-only"},fetchImpl,clock:()=>Date.parse("2026-12-15T00:00:00Z"),onReadEvidence:value=>evidence.push(value)});
 await expect(tick()).resolves.toEqual({status:"not-due"});
 expect(evidence.sort()).toEqual([ledgerExpected,runsExpected].sort());
 expect(f.calls.filter(x=>x.options.method==="POST").map(x=>x.url)).toEqual([health,heartbeat]);
});
test("scheduled handler logs only fixed read outcomes, not raw ledger or credentials",async()=>{
 const f=fixture(),old=globalThis.fetch,log=jest.spyOn(console,"log").mockImplementation(()=>{});
 try{
  globalThis.fetch=f.fetchImpl;
  await worker.scheduled({cron:"*/5 * * * *"},{...env,CUTOVER_WATCHDOG_DELIVERY_MODE:"approved-transition-only"});
  expect(log.mock.calls).toContainEqual(["Production watchdog read:","ledger-canonical-revision-zero"]);
  expect(log.mock.calls).toContainEqual(["Production watchdog read:","execution-workflow-read-verified"]);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/test-github|hc-ping|baselineSha|workflow_runs/);
 }finally{globalThis.fetch=old;log.mockRestore();}
});
