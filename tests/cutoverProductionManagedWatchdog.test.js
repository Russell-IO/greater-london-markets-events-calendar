import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {newLedger} from "../scripts/ci/cutoverLedger.js";
import {STATE_PATH,STATE_BRANCH} from "../scripts/ci/cutoverStore.js";
import {createManagedWatchdogReaders,createProductionManagedWatchdog} from "../scripts/ci/cutoverProductionManagedWatchdog.js";

const token="fake-read-token";
const heartbeat="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc";
const health="https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc";
const env={CUTOVER_WATCHDOG_EXPECTED:"calendar-2027",CUTOVER_WATCHDOG_READ_TOKEN:token,CUTOVER_WATCHDOG_HEARTBEAT_URL:heartbeat,CUTOVER_WATCHDOG_HEALTH_URL:health};
const now=Date.parse("2027-01-01T00:31:00Z");
const reply=(status,data)=>({ok:status===200,status,json:async()=>data});
function fixture({ledgerStatus=200,runStatus=200,corrupt=false,signalStatus=200}={}){
 const calls=[];
 const bytes=Buffer.from(JSON.stringify(newLedger()));
 const ledger={type:"file",path:STATE_PATH,encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:corrupt?"a".repeat(40):createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")};
 const run={repository:{id:1187438579},head_repository:{id:1187438579},head_branch:"main",path:".github/workflows/cutover-execution.yml",event:"schedule",id:1,created_at:"2027-01-01T00:00:00Z",status:"in_progress"};
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  if(url.includes("/contents/"))return reply(ledgerStatus,ledger);
  if(url.includes("/actions/workflows/"))return reply(runStatus,{total_count:1,workflow_runs:[run]});
  return reply(signalStatus,{});
 };
 return {calls,fetchImpl,tick:createProductionManagedWatchdog({env,fetchImpl,clock:()=>now})};
}
test("readers expose no writer and use fixed GitHub read endpoints",async()=>{
 const f=fixture();
 const readers=createManagedWatchdogReaders({token,fetchImpl:f.fetchImpl,clock:()=>now});
 expect(Object.keys(readers).sort()).toEqual(["readLedger","readRuns"]);
 await expect(readers.readLedger()).resolves.toMatchObject({ledger:newLedger()});
 await expect(readers.readRuns()).resolves.toMatchObject([{id:1,status:"in_progress"}]);
 expect(f.calls[0].url).toBe("https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/"+STATE_PATH+"?ref="+encodeURIComponent(STATE_BRANCH));
 expect(f.calls[1].url).toContain("/actions/workflows/cutover-execution.yml/runs?branch=main&");
 for(const c of f.calls){
  expect(c.options).toMatchObject({method:"GET",redirect:"error",headers:{Authorization:"Bearer "+token,"User-Agent":"calendar-2027-independent-watchdog"}});
  expect(c.options.body).toBeUndefined();
 }
});
test("real policy composition sends signals without forwarding GitHub credentials",async()=>{
 const f=fixture();
 await expect(f.tick()).resolves.toEqual({status:"observing"});
 const github=f.calls.filter(c=>c.url.startsWith("https://api.github.com/"));
 const signals=f.calls.filter(c=>c.url.startsWith("https://hc-ping.com/"));
 expect(github).toHaveLength(2);
 expect(github.every(c=>c.options.method==="GET")).toBe(true);
 expect(signals.map(c=>c.url)).toEqual([health,heartbeat]);
 for(const c of signals){
  expect(c.options.method).toBe("POST");
  expect(c.options.redirect).toBe("error");
  expect(JSON.stringify(c.options)).not.toContain(token);
 }
});
test.each([[{ledgerStatus:503},"ledger-unavailable"],[{corrupt:true},"ledger-invalid"],[{runStatus:403},"workflow-evidence-unavailable"]])("read failures remain explicit: %s",async(options,reason)=>{
 const f=fixture(options);
 await expect(f.tick()).resolves.toEqual({status:"alert",reason});
 expect(f.calls.filter(c=>c.options.method==="POST").map(c=>c.url)).toEqual([health+"/fail",heartbeat]);
});
test("signal failure suppresses heartbeat",async()=>{
 const f=fixture({signalStatus:503});
 await expect(f.tick()).rejects.toThrow("not acknowledged");
 expect(f.calls.filter(c=>c.options.method==="POST").map(c=>c.url)).toEqual([health]);
});
test("missing release expectation or credential rejects before network",()=>{
 const fetchImpl=jest.fn();
 expect(()=>createProductionManagedWatchdog({env:{...env,CUTOVER_WATCHDOG_EXPECTED:""},fetchImpl})).toThrow("expectation");
 expect(()=>createProductionManagedWatchdog({env:{...env,CUTOVER_WATCHDOG_READ_TOKEN:""},fetchImpl})).toThrow("read configuration");
 expect(fetchImpl).not.toHaveBeenCalled();
});
