// Independent read-only watchdog policy; no repository mutation or scheduling.
// An external scheduler must supply authoritative ledger and workflow evidence.
import {CUTOVER} from "./cutoverPlan.js";
import {isTerminal} from "./cutoverLedger.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
const start=Date.parse(CUTOVER.start),end=Date.parse(CUTOVER.end);
export function assessCutoverWatchdog({now,armed,ledger,runs,heartbeatMs=45*60*1000,startGraceMs=30*60*1000}){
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
 if(!Array.isArray(runs))return alert("workflow-evidence-unavailable");
 const eligible=runs.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&Number.isFinite(Date.parse(r.created_at))&&Date.parse(r.created_at)>=start&&Date.parse(r.created_at)<=now);
 const latest=eligible.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)[0];
 if(!latest&&now>=start+startGraceMs)return alert("scheduled-run-missed");
 if(latest?.status==="completed"&&latest.conclusion!=="success")return alert("workflow-"+(latest.conclusion==="cancelled"?"cancelled":"failed"),"run:"+latest.id);
 const last=ledger.history.at(-1);
 if(now>=end&&["planned","baseline-verified","activation-pr-open"].includes(ledger.state))return alert("activation-window-expired");
 if(last&&now-Date.parse(last.at)>=heartbeatMs)return alert("ledger-stalled","stalled:"+ledger.revision);
 if(!last&&now>=start+heartbeatMs)return alert("no-ledger-progress");
 return {status:"observing",state:ledger.state};
}
