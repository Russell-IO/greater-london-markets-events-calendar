// Separate scheduled Worker. Never writes GitHub or serves HTTP.
// An explicit reviewed delivery mode is required; no implicit downgrade.
import {createProductionManagedWatchdog} from "./cutoverProductionManagedWatchdog.js";
import {createCutoverEmailTransport} from "./cutoverEmailTransport.js";

export function createProductionWorkerTick({env,fetchImpl=globalThis.fetch,clock=Date.now}){
 const mode=env?.CUTOVER_WATCHDOG_DELIVERY_MODE;
 if(mode!=="durable-incident-gateway"&&mode!=="approved-transition-only")throw Error("Watchdog delivery mode not approved");
 const send=mode==="durable-incident-gateway"?createCutoverEmailTransport({
  endpoint:env.CUTOVER_WATCHDOG_EMAIL_ENDPOINT,token:env.CUTOVER_WATCHDOG_EMAIL_TOKEN,recipient:env.CUTOVER_WATCHDOG_EMAIL_RECIPIENT,fetchImpl
 }):undefined;
 return createProductionManagedWatchdog({env,fetchImpl,clock,send});
}
export default {
 async scheduled(controller,env){
  if(controller.cron!=="*/5 * * * *")throw Error("Unexpected production watchdog schedule");
  try{
   const result=await createProductionWorkerTick({env})();
   console.log("Production watchdog tick:",result.status,result.reason??result.state??"no-alert");
  }catch{
   // Avoid leaking provider details, URLs, credentials or response bodies.
   throw Error("Production watchdog tick failed");
  }
 }
};
