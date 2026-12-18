// Pure independent monitoring policy; no network, scheduler or paid service.
// Inputs must be independently verified by the hosted reader. A successful
// Actions run alone is not evidence that retrieval or publication succeeded.
const minute=60000,hour=60*minute,day=24*hour;
export const MONITORING_HEALTH_LIMITS=Object.freeze({
 scheduleGraceMs:45*minute,workerLimitMs:30*minute,pendingLimitMs:26*hour
});
const validTime=v=>Number.isSafeInteger(v)&&v>=0;
const positive=v=>Number.isSafeInteger(v)&&v>0;
const sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const states=new Set(["queued","in_progress","waiting","pending","requested","completed"]);
const terminal=new Set(["success","failure","cancelled","timed_out","action_required","neutral","skipped","stale","startup_failure"]);
const outcomes=new Set(["finished","published","submitted","pending","held","disabled"]);
const knownReasons=new Set(["lease-held","run-unresolved","pending-observations","publication-unresolved","notification-uncertain","provider-review-reconciliation"]);
const result=(status,reason)=>({status,reason});
const alert=reason=>result("alert",reason);
function slots(now){
 const today=Math.floor(now/day)*day;
 return [today-day+18*hour+17*minute,today+6*hour+17*minute,today+18*hour+17*minute].filter(t=>t<=now);
}
function validRun(r,now){
 return r&&positive(r.runId)&&positive(r.attempt)&&["schedule","workflow_dispatch"].includes(r.event)&&validTime(r.createdAt)&&r.createdAt<=now&&states.has(r.status)&&
 (r.status==="completed"?terminal.has(r.conclusion):r.conclusion===null)&&
 (r.monitorJob===null||r.monitorJob&&states.has(r.monitorJob.status)&&(r.monitorJob.status==="completed"?terminal.has(r.monitorJob.conclusion):r.monitorJob.conclusion===null)&&(r.monitorJob.result===null||outcomes.has(r.monitorJob.result)));
}
function validRecovery(r,now){
 return r&&["review-required","no-observed-blocker"].includes(r.status)&&sha(r.snapshotDigest)&&Array.isArray(r.reasons)&&new Set(r.reasons).size===r.reasons.length&&r.reasons.every(x=>knownReasons.has(x))&&
 (r.lease===null||r.lease&&typeof r.lease.holder==="string"&&validTime(r.lease.acquiredAt)&&r.lease.acquiredAt<=now)&&
 (r.latestRun===null||r.latestRun&&["running","failed","finished","reconciled"].includes(r.latestRun.status)&&validTime(r.latestRun.updatedAt)&&r.latestRun.updatedAt<=now)&&
 r.pending&&Array.isArray(r.pending.observationIds)&&r.pending.observationIds.every(v=>typeof v==="string")&&
 (r.publication===null||r.publication&&["prepared","submitted","held","published","reconciled"].includes(r.publication.status))&&
 r.reasons.includes("lease-held")===(r.lease!==null)&&r.reasons.includes("pending-observations")===(r.pending.observationIds.length>0)&&
 r.reasons.includes("run-unresolved")===["running","failed"].includes(r.latestRun?.status)&&
 r.reasons.includes("publication-unresolved")===["prepared","submitted","held"].includes(r.publication?.status)&&
 (r.status==="review-required")===(r.reasons.length>0);
}
export function assessMonitoringHealth({enabled=false,now,armedAt,runs,recovery}={}){
 if(enabled===false)return result("disabled","not-armed");
 if(enabled!==true||!validTime(now)||!validTime(armedAt)||armedAt>now)return alert("activation-evidence-invalid");
 if(!Array.isArray(runs)||runs.length>100||!runs.every(r=>validRun(r,now))||new Set(runs.map(r=>r.runId)).size!==runs.length)return alert("workflow-evidence-unavailable");
 if(!validRecovery(recovery,now))return alert("journal-evidence-unavailable");
 const {lease,latestRun,pending,publication,reasons}=recovery;
 const leaseAge=lease?now-lease.acquiredAt:null;
 if(lease&&leaseAge>=MONITORING_HEALTH_LIMITS.workerLimitMs)return alert("lease-stalled");
 if(latestRun?.status==="failed")return alert("run-failed");
 if(reasons.includes("notification-uncertain")||reasons.includes("provider-review-reconciliation"))return alert("notification-reconciliation-required");
 if(publication?.status==="held")return alert("publication-held");
 if(latestRun?.status==="running"&&(!lease||now-latestRun.updatedAt>=MONITORING_HEALTH_LIMITS.workerLimitMs))return alert("run-stalled");
 if(pending.observationIds.length&&(!latestRun||now-latestRun.updatedAt>=MONITORING_HEALTH_LIMITS.pendingLimitMs))return alert("pending-evidence-overdue");
 // A manual run cannot satisfy the scheduled obligation. During a new slot's
 // grace period the previous matured slot still needs evidence. The hosted
 // reader must supply a complete bounded window covering these slots.
 const due=slots(now).filter(t=>t>=armedAt&&now-t>=MONITORING_HEALTH_LIMITS.scheduleGraceMs).at(-1);
 if(due!==undefined){
  const candidates=runs.filter(r=>r.event==="schedule"&&r.createdAt>=due&&r.createdAt<=due+MONITORING_HEALTH_LIMITS.scheduleGraceMs);
  if(candidates.length!==1)return alert(candidates.length?"scheduled-run-ambiguous":"scheduled-run-missed");
  const r=candidates[0];
  if(r.status!=="completed"){
   if(now-r.createdAt>=MONITORING_HEALTH_LIMITS.workerLimitMs)return alert("workflow-stalled");
   return result("observing","workflow-in-progress");
  }
  if(r.conclusion!=="success")return alert("workflow-"+(r.conclusion==="cancelled"?"cancelled":"failed"));
  if(r.monitorJob?.status!=="completed"||r.monitorJob.conclusion!=="success"||!["finished","published","submitted","pending"].includes(r.monitorJob.result))return alert("monitor-job-unconfirmed");
 }
 if(lease||latestRun?.status==="running")return result("observing","operation-in-progress");
 if(pending.observationIds.length||reasons.includes("publication-unresolved"))return result("observing","publication-pending");
 return due===undefined?result("observing","schedule-not-due"):result("healthy","scheduled-operation-confirmed");
}
