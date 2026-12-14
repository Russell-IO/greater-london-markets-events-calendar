// Independent read-only watchdog policy; no repository mutation or scheduling.
// An external scheduler must supply authoritative ledger and workflow evidence.
import {CUTOVER} from "./cutoverPlan.js";
import {isTerminal} from "./cutoverLedger.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
const start=Date.parse(CUTOVER.start),end=Date.parse(CUTOVER.end);
// Monitoring deadline only: catch-up schedule ends after Jan 3 UTC.
// This does not extend the Jan 2 activation deadline or authorize any writes.
export const WATCHDOG_COMPLETION_DEADLINE="2027-01-04T00:00:00Z";
export function assessCutoverWatchdog({now,armed,ledger,runs,heartbeatMs=45*60*1000,startGraceMs=30*60*1000,independentDeadlines=false}){
 if(!Number.isFinite(now)||!Number.isSafeInteger(heartbeatMs)||heartbeatMs<=0||!Number.isSafeInteger(startGraceMs)||startGraceMs<=0)throw Error("Invalid watchdog time");
 const alert=(reason,key=reason)=>({status:"alert",reason,key:"calendar-2027:watchdog:"+key});
 if(now<start)return {status:"not-due"};
 if(armed!==true)return alert("not-armed");
 if(!ledger)return alert("ledger-unavailable");
 try{validatePersistedLedger(ledger);}catch{return alert("ledger-invalid");}
 if(isTerminal(ledger)){
  if(ledger.notification!=="sent")return alert("terminal-notification-unconfirmed","notification:"+ledger.state);
  return {status:"terminal",state:ledger.state};
 }
 if(independentDeadlines&&now>=Date.parse(WATCHDOG_COMPLETION_DEADLINE))return alert("cutover-completion-overdue","completion:"+ledger.revision);
 if(independentDeadlines&&now>=end&&["planned","baseline-verified","activation-pr-open"].includes(ledger.state))return alert("activation-window-expired");
 if(!Array.isArray(runs))return alert("workflow-evidence-unavailable");
 const eligible=runs.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&Number.isFinite(Date.parse(r.created_at))&&Date.parse(r.created_at)>=start&&Date.parse(r.created_at)<=now);
 const latest=eligible.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)[0];
 const last=ledger.history.at(-1);
 if(!latest&&now>=start+startGraceMs&&(!independentDeadlines||!last))return alert("scheduled-run-missed");
 if(latest?.status==="completed"&&latest.conclusion!=="success")return alert("workflow-"+(latest.conclusion==="cancelled"?"cancelled":"failed"),"run:"+latest.id);
 // A queued, skipped or apparently successful run with no durable progress
 // does not by itself establish execution started. A recent in-progress run
 // is provisional start evidence; the separate ledger-progress timeout remains.
 if(independentDeadlines&&!last&&now>=start+startGraceMs&&!eligible.some(r=>r.status==="in_progress"))return alert("cutover-start-unconfirmed");
 if(now>=end&&["planned","baseline-verified","activation-pr-open"].includes(ledger.state))return alert("activation-window-expired");
 if(last&&now-Date.parse(last.at)>=heartbeatMs)return alert("ledger-stalled","stalled:"+ledger.revision);
 if(!last&&now>=start+heartbeatMs)return alert("no-ledger-progress");
 return {status:"observing",state:ledger.state};
}
export function assessProductionCutoverWatchdog(options){
 return assessCutoverWatchdog({...options,independentDeadlines:true});
}
