// Synthetic-only Cloudflare scheduled runtime proof. No GitHub requests,
// release credentials, production bindings, public routes or ledger writes.
import {createManagedWatchdogTick} from "./cutoverManagedWatchdog.js";
import {assessCutoverWatchdog} from "./cutoverWatchdog.js";
import {newLedger,nextLedger} from "./cutoverLedger.js";
import {CUTOVER} from "./cutoverPlan.js";
const start=Date.parse(CUTOVER.start),at=new Date(start).toISOString();
const run={id:1,created_at:at,status:"in_progress",conclusion:null};
const scenarios=new Set(["observing","missed","cancelled","failed","invalid","stalled","notification-unconfirmed","github-unavailable","delivery-unavailable"]);
export function createSandboxWatchdog({env,fetchImpl=globalThis.fetch}){
 const scenario=env?.CUTOVER_WATCHDOG_SANDBOX_SCENARIO;
 if(!scenarios.has(scenario))throw Error("Unknown synthetic watchdog scenario");
 let ledger=newLedger(),runs=[run],now=start+31*60000;
 switch(scenario){
  case "missed":runs=[];break;
  case "cancelled":runs=[{...run,status:"completed",conclusion:"cancelled"}];break;
  case "failed":runs=[{...run,status:"completed",conclusion:"failure"}];break;
  case "invalid":ledger={};break;
  case "stalled":{
   const sha="a".repeat(40);
   const evidence=["production","privacy"].map((kind,i)=>({kind,runId:i+1,runAttempt:1,artifactId:i+3,workflowSha:sha,digest:"sha256:"+"b".repeat(64)}));
   ledger=nextLedger(ledger,{type:"baseline-verified",sha,evidence,at,runId:"1"},0);
   now=start+46*60000;break;
  }
  case "notification-unconfirmed":ledger=nextLedger(ledger,{type:"premerge-failed",at,runId:"1"},0);break;
 }
 return createManagedWatchdogTick({
  readLedger:async()=>{if(scenario==="github-unavailable")throw Error("Synthetic repository outage");return {ledger};},
  readRuns:async()=>{if(scenario==="github-unavailable")throw Error("Synthetic workflow outage");return runs;},
  assess:assessCutoverWatchdog,clock:()=>now,
  heartbeatUrl:env.CUTOVER_WATCHDOG_HEARTBEAT_URL,
  healthUrl:env.CUTOVER_WATCHDOG_HEALTH_URL,
  fetchImpl:scenario==="delivery-unavailable"?async()=>({status:503}):fetchImpl
 });
}
export default {
 async scheduled(controller,env){
  if(controller.cron!=="*/5 * * * *")throw Error("Unexpected watchdog sandbox schedule");
  const result=await createSandboxWatchdog({env})();
  console.log("Synthetic watchdog scenario:",env.CUTOVER_WATCHDOG_SANDBOX_SCENARIO,result.status,result.reason??"no-alert");
 }
};
