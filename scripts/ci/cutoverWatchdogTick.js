import {InvalidCutoverLedgerError} from "./cutoverStore.js";
// Host-neutral independent watchdog tick. No release writer or GitHub mutation.
// External host must schedule it and supply authenticated readers and a
// durable-idempotent alert transport, independently of GitHub Actions.
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createWatchdogTick({readLedger,readRuns,assess,send,clock=Date.now,armed}){
 need([readLedger,readRuns,assess,send].every(f=>typeof f==="function")&&typeof armed==="boolean","Invalid independent watchdog configuration");
 return async function tick(){
  const [state,workflow]=await Promise.allSettled([Promise.resolve().then(readLedger),Promise.resolve().then(readRuns)]);
  const decision=assess({now:clock(),armed,ledger:state.status==="fulfilled"?state.value.ledger:state.reason instanceof InvalidCutoverLedgerError?{}:null,runs:workflow.status==="fulfilled"?workflow.value:null});
  if(decision.status!=="alert")return decision;
  const receipt=await send({key:decision.key,subject:"Calendar 2027 cutover watchdog — "+decision.reason,text:"Independent cutover watchdog detected: "+decision.reason+"\nReview https://github.com/SachinKainth/greater-london-markets-events-calendar/actions and the cutover ledger. No production changes were made by the watchdog."});
  need(receipt?.accepted===true&&receipt.key===decision.key,"Watchdog notification not confirmed");
  return {...decision,notification:"accepted"};
 };
}
