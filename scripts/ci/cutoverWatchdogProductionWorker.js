// Separate scheduled Worker. Never writes GitHub or serves HTTP.
// An explicit reviewed delivery mode is required; no implicit downgrade.
import {createProductionManagedWatchdog} from "./cutoverProductionManagedWatchdog.js";
import {createCutoverEmailTransport} from "./cutoverEmailTransport.js";

export function createProductionWorkerTick({env,fetchImpl=globalThis.fetch,clock=Date.now,onReadEvidence}){
 const mode=env?.CUTOVER_WATCHDOG_DELIVERY_MODE;
 if(mode!=="durable-incident-gateway"&&mode!=="approved-transition-only")throw Error("Watchdog delivery mode not approved");
 const send=mode==="durable-incident-gateway"?createCutoverEmailTransport({
  endpoint:env.CUTOVER_WATCHDOG_EMAIL_ENDPOINT,token:env.CUTOVER_WATCHDOG_EMAIL_TOKEN,recipient:env.CUTOVER_WATCHDOG_EMAIL_RECIPIENT,fetchImpl
 }):undefined;
 return createProductionManagedWatchdog({env,fetchImpl,clock,send,onReadEvidence});
}
// Only exact, fixed messages from our own validation/transport guards may
// escape the handler. Never log an arbitrary exception or response body.
const safeFailureMessages=new Set([
 "Watchdog delivery mode not approved",
 "Watchdog release expectation not configured",
 "Missing watchdog read configuration",
 "Invalid managed heartbeat check configuration",
 "Invalid managed health check configuration",
 "Managed checks must be separate",
 "Managed heartbeat signal transport uncertain",
 "Managed health signal transport uncertain",
 "Managed heartbeat signal not acknowledged",
 "Managed health signal not acknowledged"
]);
export default {
 async scheduled(controller,env){
  if(controller.cron!=="*/5 * * * *")throw Error("Unexpected production watchdog schedule");
  try{
   const result=await createProductionWorkerTick({env,onReadEvidence:status=>console.log("Production watchdog read:",status)})();
   console.log("Production watchdog tick:",result.status,result.reason??result.state??"no-alert");
  }catch(error){
   // Avoid leaking provider details, URLs, credentials or response bodies.
   const diagnostic=safeFailureMessages.has(error?.message)?": "+error.message:"";
   // Do not attach an untrusted cause: platform logs may expose its contents.
   // eslint-disable-next-line preserve-caught-error
   throw Error("Production watchdog tick failed"+diagnostic);
  }
 }
};
