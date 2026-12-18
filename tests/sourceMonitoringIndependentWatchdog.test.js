/** @jest-environment node */
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {initialSharedMonitoringFiles,MONITORING_STATE_BRANCH} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {createIndependentMonitoringWatchdog,MONITORING_WATCHDOG_MAX_GITHUB_READS} from "../scripts/evidence/sourceMonitoringIndependentWatchdog.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/";
const now=Date.parse("2026-12-26T08:00:00Z");
const health="https://hc-ping.com/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",heartbeat="https://hc-ping.com/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const env={SOURCE_MONITORING_WATCHDOG_ENABLED:"true",SOURCE_MONITORING_WATCHDOG_EXPECTED:"calendar-source-monitoring-pilot",SOURCE_MONITORING_WATCHDOG_ARMED_AT:"2026-12-26T00:00:00.000Z",SOURCE_MONITORING_WATCHDOG_READ_TOKEN:"read-only-fixture",SOURCE_MONITORING_WATCHDOG_HEALTH_URL:health,SOURCE_MONITORING_WATCHDOG_HEARTBEAT_URL:heartbeat};
function fixture(){
 const routes=new Map(initialSharedMonitoringFiles().map(f=>{
  const bytes=Buffer.from(f.content),sha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  return [root+"contents/"+f.path+"?ref="+encodeURIComponent(MONITORING_STATE_BRANCH),{type:"file",path:f.path,encoding:"base64",content:bytes.toString("base64"),sha,size:bytes.length}];
 }));
 const repository={id:1187438579,full_name:"SachinKainth/greater-london-markets-events-calendar"},head_sha="c".repeat(40);
 const run={id:123,run_attempt:1,repository,head_repository:repository,head_branch:"main",path:".github/workflows/source-monitoring.yml",event:"schedule",head_sha,created_at:"2026-12-26T06:18:00Z",status:"completed",conclusion:"success"};
 const job={id:456,run_id:123,run_attempt:1,head_sha,name:"monitor",status:"completed",conclusion:"success",steps:[{name:"Run protected monitoring operation",number:4,status:"completed",conclusion:"success"},{name:"Monitoring result: finished",number:5,status:"completed",conclusion:"success"}]};
 const list=root+"actions/workflows/source-monitoring.yml/runs?branch=main&event=schedule&per_page=20&created="+encodeURIComponent(">="+new Date(now-36*3600000).toISOString());
 routes.set(list,{total_count:1,workflow_runs:[run]});
 routes.set(root+"actions/runs/123/attempts/1/jobs?per_page=100",{total_count:1,jobs:[job]});
 const fetchImpl=jest.fn(async(url,options)=>{
  if(url.startsWith(root)){
   expect(options.method).toBe("GET");expect(options.headers.Authorization).toBe("Bearer read-only-fixture");expect(options.redirect).toBe("error");
   return new Response(JSON.stringify(routes.get(url)??{}),{status:routes.has(url)?200:404});
  }
  expect([health,health+"/fail",heartbeat]).toContain(url);
  expect(options.method).toBe("POST");expect(options.headers.Authorization).toBeUndefined();
  return new Response("OK",{status:200});
 });
 return {routes,list,job,fetchImpl,tick:createIndependentMonitoringWatchdog({env,clock:()=>now,fetchImpl})};
}
test("disabled watchdog is inert and malformed activation is rejected",async()=>{
 const fetchImpl=jest.fn();
 expect(await createIndependentMonitoringWatchdog({env:{},fetchImpl})()).toEqual({status:"disabled",reason:"not-armed"});
 expect(fetchImpl).not.toHaveBeenCalled();
 expect(()=>createIndependentMonitoringWatchdog({env:{...env,SOURCE_MONITORING_WATCHDOG_ARMED_AT:"yesterday"},fetchImpl})).toThrow("timestamp");
});
test("composed watchdog verifies seven journals twice and exact workflow attempt, then signals health before heartbeat",async()=>{
 const f=fixture();
 expect(await f.tick()).toEqual({status:"healthy",reason:"scheduled-operation-confirmed"});
 const calls=f.fetchImpl.mock.calls,reads=calls.filter(c=>c[0].startsWith(root)),signals=calls.filter(c=>!c[0].startsWith(root));
 expect(reads).toHaveLength(17);expect(reads.length).toBeLessThanOrEqual(MONITORING_WATCHDOG_MAX_GITHUB_READS);
 expect(signals.map(c=>c[0])).toEqual([health,heartbeat]);
});
test("missing or corrupted journal fails closed but acknowledges the watchdog heartbeat",async()=>{
 const f=fixture();
 f.routes.delete(root+"contents/source-monitoring-state/lease.json?ref="+encodeURIComponent(MONITORING_STATE_BRANCH));
 expect(await f.tick()).toEqual({status:"alert",reason:"journal-evidence-unavailable"});
 expect(f.fetchImpl.mock.calls.slice(-2).map(c=>c[0])).toEqual([health+"/fail",heartbeat]);
});
test("green workflow without valid result marker is unhealthy",async()=>{
 const f=fixture();f.job.steps.pop();
 expect(await f.tick()).toEqual({status:"alert",reason:"monitor-job-unconfirmed"});
 expect(f.fetchImpl.mock.calls.slice(-2).map(c=>c[0])).toEqual([health+"/fail",heartbeat]);
});
test("missing scheduled run is not masked by intact operational journals",async()=>{
 const f=fixture();f.routes.set(f.list,{total_count:0,workflow_runs:[]});
 expect(await f.tick()).toEqual({status:"alert",reason:"scheduled-run-missed"});
});
test("per-tick request budget is independent across successive invocations",async()=>{
 const f=fixture();await f.tick();await f.tick();
 expect(f.fetchImpl.mock.calls.filter(c=>c[0].startsWith(root))).toHaveLength(34);
});
