/** @jest-environment node */
import {assessMonitoringHealth} from "../scripts/evidence/sourceMonitoringHealthPolicy.js";
const time=s=>Date.parse("2026-12-26T"+s+"Z");
const armedAt=time("00:00:00"),now=time("08:00:00");
const run={runId:123,attempt:1,event:"schedule",createdAt:time("06:18:00"),status:"completed",conclusion:"success",monitorJob:{status:"completed",conclusion:"success",result:"finished"}};
const recovery={status:"no-observed-blocker",snapshotDigest:"a".repeat(64),reasons:[],lease:null,latestRun:null,pending:{observationIds:[]},publication:null};
const assess=(overrides={})=>assessMonitoringHealth({enabled:true,now,armedAt,runs:[run],recovery,...overrides});
const expectAlert=(overrides,reason)=>expect(assess(overrides)).toEqual({status:"alert",reason});
const held=(changes={},reasons=["lease-held"])=>({...recovery,status:"review-required",reasons,lease:{holder:"github:123:1",acquiredAt:time("07:50:00")},...changes});
test("disabled monitoring is inert and first slot is not prematurely overdue",()=>{
 expect(assessMonitoringHealth()).toEqual({status:"disabled",reason:"not-armed"});
 expect(assess({now:time("06:30:00"),runs:[]})).toEqual({status:"observing",reason:"schedule-not-due"});
});
test("only verified scheduled completion is healthy",()=>{
 expect(assess()).toEqual({status:"healthy",reason:"scheduled-operation-confirmed"});
 expectAlert({runs:[{...run,event:"workflow_dispatch"}]},"scheduled-run-missed");
 expectAlert({runs:[{...run,monitorJob:{...run.monitorJob,result:"disabled"}}]},"monitor-job-unconfirmed");
 expectAlert({runs:[{...run,monitorJob:null}]},"monitor-job-unconfirmed");
});
test("scheduled failure, cancellation, ambiguous candidates and stalled workflow alert",()=>{
 expectAlert({runs:[{...run,conclusion:"failure"}]},"workflow-failed");
 expectAlert({runs:[{...run,conclusion:"cancelled"}]},"workflow-cancelled");
 expectAlert({runs:[run,{...run,runId:124}]},"scheduled-run-ambiguous");
 expectAlert({runs:[{...run,status:"queued",conclusion:null,monitorJob:null}]},"workflow-stalled");
});
test("recent in-progress execution is observing, not a successful terminal outcome",()=>{
 expect(assess({now:time("07:03:00"),runs:[{...run,createdAt:time("06:57:00"),status:"in_progress",conclusion:null,monitorJob:null}]})).toEqual({status:"observing",reason:"workflow-in-progress"});
 expect(assess({recovery:held()})).toEqual({status:"observing",reason:"operation-in-progress"});
});
test("previous matured scheduled slot remains required during next slot grace",()=>{
 expect(assess({now:time("18:30:00")})).toEqual({status:"healthy",reason:"scheduled-operation-confirmed"});
 expectAlert({now:time("19:03:00")},"scheduled-run-missed");
});
test("stalled lease and failed run alert even if scheduled CI succeeded",()=>{
 expectAlert({recovery:held({lease:{holder:"github:123:1",acquiredAt:time("07:00:00")}})},"lease-stalled");
 expectAlert({recovery:{...recovery,status:"review-required",reasons:["run-unresolved"],latestRun:{status:"failed",updatedAt:time("07:55:00")}}},"run-failed");
 expectAlert({recovery:{...recovery,status:"review-required",reasons:["run-unresolved"],latestRun:{status:"running",updatedAt:time("07:55:00")}}},"run-stalled");
});
test("unresolved notification and held publication are not healthy",()=>{
 expectAlert({recovery:{...recovery,status:"review-required",reasons:["notification-uncertain"]}},"notification-reconciliation-required");
 expectAlert({recovery:{...recovery,status:"review-required",reasons:["publication-unresolved"],publication:{status:"held"}}},"publication-held");
});
test("pending evidence has bounded grace, never confirmed publication",()=>{
 const pending={...recovery,status:"review-required",reasons:["pending-observations","publication-unresolved"],pending:{observationIds:["monitoring:"+"b".repeat(64)]},publication:{status:"submitted"},latestRun:{status:"finished",updatedAt:time("06:20:00")}};
 expect(assess({recovery:pending})).toEqual({status:"observing",reason:"publication-pending"});
 expectAlert({recovery:{...pending,latestRun:{status:"finished",updatedAt:now-27*3600000}}},"pending-evidence-overdue");
});
test("malformed or unavailable workflow and journal facts fail closed",()=>{
 expectAlert({runs:null},"workflow-evidence-unavailable");
 expectAlert({runs:[{...run,createdAt:now+1}]},"workflow-evidence-unavailable");
 expectAlert({recovery:null},"journal-evidence-unavailable");
 expectAlert({recovery:{...recovery,reasons:["lease-held"]}},"journal-evidence-unavailable");
 expectAlert({armedAt:now+1},"activation-evidence-invalid");
});
