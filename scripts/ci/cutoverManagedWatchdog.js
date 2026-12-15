import {InvalidCutoverLedgerError} from "./cutoverStore.js";
// Managed signal adapter; no deployment or scheduling in this module.
// Healthchecks transition deduplication is not per-revision durable delivery.
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const reasons=new Set(["not-armed","ledger-unavailable","ledger-invalid","terminal-notification-unconfirmed","workflow-evidence-unavailable","scheduled-run-missed","workflow-cancelled","workflow-failed","activation-window-expired","ledger-stalled","no-ledger-progress","cutover-start-unconfirmed","cutover-completion-overdue"]);
function checkUrl(value,kind){
 need(typeof value==="string"&&/^https:\/\/hc-ping\.com\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value),"Invalid managed "+kind+" check configuration");
 return value;
}
export function createManagedWatchdogTick({readLedger,readRuns,assess,clock=Date.now,heartbeatUrl,healthUrl,fetchImpl=globalThis.fetch,sendIncident}){
 need([readLedger,readRuns,assess,clock,fetchImpl].every(f=>typeof f==="function"),"Invalid managed watchdog readers");
 need(sendIncident===undefined||typeof sendIncident==="function","Invalid incident sender");
 const heartbeat=checkUrl(heartbeatUrl,"heartbeat"),health=checkUrl(healthUrl,"health");
 need(heartbeat!==health,"Managed checks must be separate");
 async function ping(url,failed,body){
  const kind=url===heartbeat?"heartbeat":"health";
  let response;
  try{response=await fetchImpl(url+(failed?"/fail":""),{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),headers:{"Content-Type":"text/plain"},body});}
  catch{throw Error("Managed "+kind+" signal transport uncertain");}
  need(response.status===200,"Managed "+kind+" signal not acknowledged");
 }
 return async function tick(){
  const [state,runs]=await Promise.allSettled([Promise.resolve().then(readLedger),Promise.resolve().then(readRuns)]);
  const decision=assess({now:clock(),armed:true,ledger:state.status==="fulfilled"?state.value.ledger:state.reason instanceof InvalidCutoverLedgerError?{}:null,runs:runs.status==="fulfilled"?runs.value:null});
  need(decision&&["not-due","observing","terminal","alert"].includes(decision.status),"Invalid managed watchdog assessment");
  if(decision.status==="alert"){
   need(reasons.has(decision.reason),"Unknown managed watchdog reason");
   await ping(health,true,"Cutover watchdog: "+decision.reason);
  }else if(decision.status==="terminal"){
   // An acknowledged terminal failure is still a failed cutover, not green.
   need(["succeeded","premerge-failed","rolled-back","rollback-failed","blocked"].includes(decision.state),"Unknown terminal outcome");
   await ping(health,decision.state!=="succeeded","Cutover terminal: "+decision.state);
  }else if(decision.status==="observing"){
   // Observing is healthy monitoring, not proof of cutover completion.
   await ping(health,false,"Cutover progressing; not terminal");
  }else{
   // Before the release window, check transport availability without claiming
   // that the cutover has completed. Separate check names must reflect this.
   await ping(health,false,"Cutover not due");
  }
  // A new incident can require delivery even while Healthchecks is already DOWN.
  // An uncertain incident receipt must prevent heartbeat acknowledgement.
  if(sendIncident&&(decision.status==="alert"||(decision.status==="terminal"&&decision.state!=="succeeded"))){
   need(decision.incident&&typeof decision.incident.key==="string","Missing incident identity");
   const receipt=await sendIncident(decision.incident);
   need(receipt?.accepted===true&&receipt.key===decision.incident.key,"Incident delivery not confirmed");
  }
  // Only acknowledge heartbeat once the health and any configured incident signals were accepted.
  await ping(heartbeat,false,"Watchdog tick and health signal acknowledged");
  return {status:decision.status,...(decision.status==="alert"?{reason:decision.reason}:{}),...(decision.status==="terminal"?{state:decision.state}:{})};
 };
}
