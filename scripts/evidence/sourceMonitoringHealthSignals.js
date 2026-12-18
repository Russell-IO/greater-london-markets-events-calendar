// Source-monitoring-only managed signals; the annual cutover watchdog is
// intentionally untouched. At most two pings per tick, no provider retries,
// direct emails, storage writes or source retrieval.
import {assessMonitoringHealth} from "./sourceMonitoringHealthPolicy.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const url=v=>typeof v==="string"&&/^https:\/\/hc-ping\.com\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const alerts=new Set(["activation-evidence-invalid","workflow-evidence-unavailable","journal-evidence-unavailable","lease-stalled","run-failed","notification-reconciliation-required","publication-held","run-stalled","pending-evidence-overdue","scheduled-run-ambiguous","scheduled-run-missed","workflow-stalled","workflow-cancelled","workflow-failed","monitor-job-unconfirmed"]);
const observing=new Set(["workflow-in-progress","operation-in-progress","publication-pending","schedule-not-due"]);
export function createMonitoringHealthTick({enabled=false,armedAt,readRuns,readRecovery,healthUrl,heartbeatUrl,clock=Date.now,fetchImpl=globalThis.fetch}={}){
 if(enabled===false)return async()=>({status:"disabled",reason:"not-armed"});
 need(enabled===true&&Number.isSafeInteger(armedAt)&&armedAt>=0&&[readRuns,readRecovery,clock,fetchImpl].every(f=>typeof f==="function")&&url(healthUrl)&&url(heartbeatUrl)&&healthUrl!==heartbeatUrl,"Invalid source-monitoring watchdog controls");
 async function ping(target,failed,body,kind){
  let response;
  try{response=await fetchImpl(target+(failed?"/fail":""),{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),headers:{"Content-Type":"text/plain"},body});}
  catch{throw Error("Source-monitoring "+kind+" signal transport uncertain");}
  try{need(response.status===200,"Source-monitoring "+kind+" signal unconfirmed");}
  finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 }
 return async function tick(){
  // Independently collect bounded read-only facts. Errors become unavailable
  // evidence, never green. Do not expose raw API responses or exceptions.
  const now=clock();
  const [runs,recovery]=await Promise.allSettled([
   Promise.resolve().then(()=>readRuns({now,armedAt})),
   Promise.resolve().then(()=>readRecovery({now,armedAt}))
  ]);
  const decision=assessMonitoringHealth({enabled:true,now,armedAt,runs:runs.status==="fulfilled"?runs.value:null,recovery:recovery.status==="fulfilled"?recovery.value:null});
  const valid=decision.status==="alert"?alerts.has(decision.reason):decision.status==="observing"?observing.has(decision.reason):decision.status==="healthy"&&decision.reason==="scheduled-operation-confirmed";
  need(valid,"Invalid source-monitoring health decision");
  // Observing means no overdue condition detected, not successful publication.
  // Healthchecks handles transition-based alert deduplication. Heartbeat is
  // acknowledged only after the health signal was accepted.
  await ping(healthUrl,decision.status==="alert","Source monitoring: "+decision.status+" / "+decision.reason,"health");
  await ping(heartbeatUrl,false,"Source-monitoring watchdog tick acknowledged","heartbeat");
  return decision;
 };
}
