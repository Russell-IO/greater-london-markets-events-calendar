// Stable incident identity for an independent, durably idempotent sender.
// This module does not persist receipts or assume Healthchecks deduplicates keys.
const reasons=new Set(["not-armed","ledger-unavailable","ledger-invalid","terminal-notification-unconfirmed","workflow-evidence-unavailable","scheduled-run-missed","workflow-cancelled","workflow-failed","activation-window-expired","ledger-stalled","no-ledger-progress","cutover-start-unconfirmed","cutover-completion-overdue"]);
const terminalFailures=new Set(["premerge-failed","rolled-back","rollback-failed","blocked"]);
const need=(ok,msg)=>{if(!ok)throw Error(msg);};

export function createWatchdogIncident(decision,ledger){
 if(decision.status!=="alert"&&!(decision.status==="terminal"&&decision.state!=="succeeded"))return null;
 const terminal=decision.status==="terminal";
 need(terminal?terminalFailures.has(decision.state):reasons.has(decision.reason),"Unknown watchdog incident");
 const reason=terminal?"terminal-"+decision.state:decision.reason;
 // Policy has validated the ledger for all reasons except these early exits.
 const revision=["not-armed","ledger-unavailable","ledger-invalid"].includes(reason)?null:ledger?.revision;
 need(revision===null||Number.isSafeInteger(revision)&&revision>=0,"Missing trusted incident revision");
 let run="";
 if(["workflow-cancelled","workflow-failed"].includes(reason)){
  const match=/^calendar-2027:watchdog:run:([1-9][0-9]*)$/.exec(decision.key??"");
  need(match,"Missing workflow incident identity");
  run=":run:"+match[1];
 }
 const key="calendar-2027:watchdog:incident:"+reason+":revision:"+(revision===null?"unknown":revision)+run;
 return {key,reason,revision};
}

// Use a gateway with a durable, release-lifetime idempotency guarantee;
// repeated calls with the same key must return the same acceptance receipt.
export function createWatchdogIncidentSender(send){
 need(typeof send==="function","Missing incident delivery transport");
 return async incident=>{
  need(incident&&/^calendar-2027:watchdog:incident:[a-z0-9:-]+$/.test(incident.key),"Invalid incident identity");
  const {key,reason,revision}=incident;
  const receipt=await send({key,subject:"Calendar 2027 watchdog — "+reason,text:"Independent watchdog incident: "+reason+"\nLedger revision: "+(revision===null?"unknown":revision)+"\nIncident: "+key+"\nReview the cutover ledger and execution workflow. No production changes were made by the watchdog."});
  need(receipt?.accepted===true&&receipt.key===key,"Incident delivery not confirmed");
  return {accepted:true,key};
 };
}
