// Provider-neutral terminal email contract. The configured transport must
// deduplicate a stable key across retries; no address or credentials in state.
import {isTerminal,nextLedger} from "./cutoverLedger.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
const root="https://github.com/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const advice={succeeded:"No action required.", "premerge-failed":"Review verification and PR closure before manual recovery.", "rolled-back":"Review original failure; do not reactivate automatically.", "rollback-failed":"Urgent: inspect both hosts and reconcile rollback manually.",blocked:"Urgent: reconcile repository and both hosts before further writes."};
export function terminalEmail(ledger){
 validatePersistedLedger(ledger);
 need(isTerminal(ledger),"No terminal cutover outcome");
 const e=ledger.history.find(x=>Object.hasOwn(advice,x.state));
 need(e,"Missing terminal event");
 const confirmed=ledger.state==="succeeded"||ledger.state==="rolled-back";
 const lines=["Annual calendar 2027 cutover: "+ledger.state,"Outcome time (UTC): "+e.at,
  "Baseline SHA: "+(ledger.baselineSha??"not established"),
  "Activation SHA: "+(ledger.activationSha??"not established"),
  "Rollback SHA: "+(ledger.rollbackSha??"not established"),
  "Activation PR: "+(ledger.activationPr?root+"/pull/"+ledger.activationPr:"none recorded"),
  "Rollback PR: "+(ledger.rollbackPr?root+"/pull/"+ledger.rollbackPr:"none recorded"),
  "GitHub Pages: "+(confirmed?"verified for terminal configuration":"not confirmed by terminal ledger"),
  "Cloudflare: "+(confirmed?"verified for terminal configuration":"not confirmed by terminal ledger"),
  "Privacy: "+(confirmed?"verified for terminal configuration":"not confirmed by terminal ledger"),
  "Rollback: "+(ledger.state==="rolled-back"?"verified restored":ledger.state==="rollback-failed"?"failed or incomplete":ledger.rollbackPr?"attempted, not confirmed":"not recorded"),
  "Controller run: "+root+"/actions/runs/"+e.runId,
  "Action: "+advice[ledger.state]];
 for(const proof of ledger.baselineEvidence??[])lines.push("Baseline "+proof.kind+" evidence: "+root+"/actions/runs/"+proof.runId);
 return {key:ledger.release+":"+e.revision+":"+ledger.state,subject:"Calendar 2027 cutover — "+ledger.state,text:lines.join("\n")};
}
export function createTerminalNotifier({store,send,clock=Date.now,readEvidence,prepareEmail}){
 need(typeof send==="function","Missing idempotent email transport");
 return async function notify({runId}){
  const {ledger,blobSha}=await store.read();
  const base=terminalEmail(ledger);
  if(ledger.notification==="sent")return {status:"already-sent"};
  const build=async()=>{
   const email={...base};
   if(readEvidence){
    try{
     const lines=await readEvidence(ledger);
     need(Array.isArray(lines)&&lines.every(x=>typeof x==="string"),"Invalid terminal evidence lines");
     const extra="\n"+lines.join("\n");
     need(email.text.length+extra.length<=20000,"Terminal evidence exceeds email bound");
     email.text+=extra;
    }catch{
     // Evidence enrichment is optional; terminal ledger outcome is not.
     // Never include raw read errors or claim unavailable evidence passed.
     email.text+="\nDetailed verification evidence unavailable; review the controller run and ledger before further action.";
    }
   }
   return email;
  };
  const email=prepareEmail?await prepareEmail(base.key,build):await build();
  need(email.key===base.key,"Unexpected prepared notification key");
  let accepted=false;
  try{const receipt=await send(email);accepted=receipt?.accepted===true&&receipt.key===email.key;}catch{/* No raw provider error or credentials in ledger. */}
  const result=await store.advance({expectedBlobSha:blobSha,expectedRevision:ledger.revision,event:{type:accepted?"notification-sent":"notification-failed",at:new Date(clock()).toISOString(),runId},transition:nextLedger});
  return {status:accepted?"accepted":"failed",notification:result.ledger.notification};
 };
}
