/** @jest-environment node */
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {applyMonitoringOperatorRecovery} from "../scripts/evidence/sourceMonitoringOperatorRecovery.js";
import {inspectMonitoringOperator} from "../scripts/evidence/sourceMonitoringOperatorInspection.js";
import {initialSharedMonitoringFiles,newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
const repo="SachinKainth/greater-london-markets-events-calendar",root="https://api.github.com/repos/"+repo;
const target="ops/source-monitoring-storage-drill-123-1",holder="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc";
const env={SOURCE_MONITORING_OPERATOR_TARGET:target,SOURCE_MONITORING_OPERATOR_READ_TOKEN:"read-fixture",SOURCE_MONITORING_OPERATOR_WRITE_TOKEN:"write-fixture",SOURCE_MONITORING_OPERATOR_APPLY:"true",SOURCE_MONITORING_ENABLED:"false"};
const path="source-monitoring-state/lease.json";
function fixture(){
 const files=new Map(initialSharedMonitoringFiles().map(f=>[f.path,f.content]));
 const lease=newSharedMonitoringState("lease");
 lease.journal=advanceMonitoringLeaseState(lease.journal,{type:"acquire",holder,leaseId,at:1000});
 lease.mutationId=leaseId;files.set(path,JSON.stringify(lease)+"\n");
 const run={id:123,run_attempt:1,repository:{full_name:repo},head_repository:{full_name:repo},head_branch:"main",path:".github/workflows/source-monitoring.yml",event:"schedule",status:"completed",conclusion:"failure",head_sha:"a".repeat(40),updated_at:new Date(3000).toISOString()};
 const job={id:42,name:"monitor",run_id:123,run_attempt:1,status:"completed",conclusion:"failure",runner_id:5,started_at:new Date(0).toISOString(),completed_at:new Date(2000).toISOString()};
 const blob=content=>{const bytes=Buffer.from(content);return {sha:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),size:bytes.length,content:bytes.toString("base64")};};
 const fetchImpl=jest.fn(async(url,options)=>{
  const u=new URL(url);
  expect(url.startsWith(root+"/")).toBe(true);expect(options.redirect).toBe("error");
  if(options.method==="PUT"){
   expect(url).toBe(root+"/contents/"+path);expect(options.headers.Authorization).toBe("Bearer write-fixture");
   const body=JSON.parse(options.body);
   expect(body.branch).toBe(target);expect(body.sha).toBe(blob(files.get(path)).sha);
   files.set(path,Buffer.from(body.content,"base64").toString("utf8"));
   return new Response("{}",{status:200});
  }
  expect(options.method).toBe("GET");expect(options.headers.Authorization).toBe("Bearer read-fixture");
  if(u.pathname.includes("/contents/")){
   expect(u.searchParams.get("ref")).toBe(target);const p=u.pathname.split("/contents/")[1];
   return new Response(JSON.stringify({type:"file",path:p,encoding:"base64",...blob(files.get(p))}),{status:200});
  }
  return new Response(JSON.stringify(u.pathname.endsWith("/jobs")?{total_count:1,jobs:[job]}:run),{status:200});
 });
 const approve=async()=>({schemaVersion:1,mode:"unstarted",target,approval:{snapshotDigest:(await inspectMonitoringOperator({env,fetchImpl})).report.snapshotDigest,evidenceDigest:"b".repeat(64),evidenceRef:"review/drill",exclusiveRecoveryConfirmed:true}});
 return {files,fetchImpl,approve,run};
}
test("reviewed drill recovery writes only the exact approved lease journal",async()=>{
 const f=fixture(),envelope=await f.approve(),prior=f.files.get("source-monitoring-state/runs.json");
 const result=await applyMonitoringOperatorRecovery({mode:"unstarted",env,envelope,fetchImpl:f.fetchImpl,clock:()=>3000});
 expect(result).toMatchObject({mode:"unstarted",target,journalWrites:1,providerReads:0,result:{status:"reconciled",runId:null}});
 expect(f.files.get("source-monitoring-state/runs.json")).toBe(prior);
 expect((await inspectMonitoringOperator({env,fetchImpl:f.fetchImpl})).report.status).toBe("no-observed-blocker");
});
test("approval is bound to mode and target and requires explicit suspension",async()=>{
 const f=fixture(),envelope=await f.approve();f.fetchImpl.mockClear();
 for(const [mode,vars] of [["pre-retrieval",env],["unstarted",{...env,SOURCE_MONITORING_OPERATOR_TARGET:"production"}],["unstarted",{...env,SOURCE_MONITORING_ENABLED:"true"}],["unstarted",{...env,SOURCE_MONITORING_OPERATOR_APPLY:"false"}]]){
  await expect(applyMonitoringOperatorRecovery({mode,env:vars,envelope,fetchImpl:f.fetchImpl})).rejects.toThrow();
 }
 expect(f.fetchImpl).not.toHaveBeenCalled();
});
test("stale approval or unconfirmed worker performs no writes",async()=>{
 const f=fixture(),envelope=await f.approve();
 await expect(applyMonitoringOperatorRecovery({mode:"unstarted",env,envelope:{...envelope,approval:{...envelope.approval,snapshotDigest:"c".repeat(64)}},fetchImpl:f.fetchImpl})).rejects.toThrow("snapshot is stale");
 f.run.status="in_progress";
 await expect(applyMonitoringOperatorRecovery({mode:"unstarted",env,envelope,fetchImpl:f.fetchImpl})).rejects.toThrow("termination unconfirmed");
 expect(f.fetchImpl.mock.calls.filter(c=>c[1].method==="PUT")).toEqual([]);
});
test("invalid approval and equal read/write credentials fail before network",async()=>{
 const f=fixture(),envelope=await f.approve();f.fetchImpl.mockClear();
 await expect(applyMonitoringOperatorRecovery({mode:"unstarted",env,envelope:{...envelope,approval:{...envelope.approval,extra:true}},fetchImpl:f.fetchImpl})).rejects.toThrow("Reviewed recovery approval");
 await expect(applyMonitoringOperatorRecovery({mode:"unstarted",env:{...env,SOURCE_MONITORING_OPERATOR_WRITE_TOKEN:env.SOURCE_MONITORING_OPERATOR_READ_TOKEN},envelope,fetchImpl:f.fetchImpl})).rejects.toThrow("Separate operator credentials");
 expect(f.fetchImpl).not.toHaveBeenCalled();
});
