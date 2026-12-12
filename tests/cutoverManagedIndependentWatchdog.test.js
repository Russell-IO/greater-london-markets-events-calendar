import {managedIndependentWatchdog} from "../scripts/ci/cutoverManagedIndependentWatchdog.js";
import {newLedger} from "../scripts/ci/cutoverLedger.js";
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
const heartbeat="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",health="https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc";
const env={CUTOVER_WATCHDOG_EXPECTED:"calendar-2027",CUTOVER_WATCHDOG_READ_TOKEN:"read-only-test",CUTOVER_WATCHDOG_HEARTBEAT_URL:heartbeat,CUTOVER_WATCHDOG_HEALTH_URL:health};
function fixture({outage=false,now="2027-01-01T00:31:00Z",runs=[]}={}){
 const calls=[];
 const bytes=Buffer.from(JSON.stringify(newLedger())+"\n"),sha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const fetchImpl=async(url,opts)=>{
  calls.push({url,method:opts.method,body:opts.body});
  if(url.startsWith("https://api.github.com/")){
   expect(opts.method).toBe("GET");expect(opts.headers.Authorization).toBe("Bearer read-only-test");
   if(outage)throw Error("private upstream error");
   const data=url.includes("/contents/")?{type:"file",path:"cutover-state/2027.json",encoding:"base64",sha,size:bytes.length,content:bytes.toString("base64")}:{total_count:runs.length,workflow_runs:runs};
   return {ok:true,status:200,json:async()=>data};
  }
  expect(opts.method).toBe("POST");expect(opts.headers.Authorization).toBeUndefined();
  return {status:200};
 };
 return {calls,tick:managedIndependentWatchdog({env,fetchImpl,clock:()=>Date.parse(now)})};
}
test("missed schedule is independently detected using actual reader and policy composition",async()=>{
 const f=fixture();await expect(f.tick()).resolves.toEqual({status:"alert",reason:"scheduled-run-missed"});
 expect(f.calls.filter(c=>c.method==="POST").map(c=>c.url)).toEqual([health+"/fail",heartbeat]);
 expect(f.calls.filter(c=>c.method==="GET")).toHaveLength(2);
});
test("GitHub outage still raises independent sanitized alert",async()=>{
 const f=fixture({outage:true});await expect(f.tick()).resolves.toEqual({status:"alert",reason:"ledger-unavailable"});
 expect(f.calls.filter(c=>c.method==="POST").map(c=>c.url)).toEqual([health+"/fail",heartbeat]);
 expect(f.calls.some(c=>c.body?.includes("private upstream error"))).toBe(false);
});
test("pre-window polling does not assert completion",async()=>{
 const f=fixture({now:"2026-12-31T23:59:00Z"});await expect(f.tick()).resolves.toEqual({status:"not-due"});expect(f.calls.filter(c=>c.method==="POST").map(c=>c.url)).toEqual([health,heartbeat]);
});
test("requires independent release expectation and valid separate signal URLs",()=>{
 expect(()=>managedIndependentWatchdog({env:{...env,CUTOVER_WATCHDOG_EXPECTED:""}})).toThrow("expectation");
 expect(()=>managedIndependentWatchdog({env:{...env,CUTOVER_WATCHDOG_HEALTH_URL:heartbeat},fetchImpl:async()=>{throw Error("Unexpected network");}})).toThrow("separate");
});
