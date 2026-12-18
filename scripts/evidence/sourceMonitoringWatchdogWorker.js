// Scheduled entry point only; no public HTTP handler or deployment action.
import {createIndependentMonitoringWatchdog} from "./sourceMonitoringIndependentWatchdog.js";
export const SOURCE_MONITORING_WATCHDOG_CRON="*/15 * * * *";
export function createMonitoringWatchdogWorker({makeWatchdog=createIndependentMonitoringWatchdog,clock=Date.now,log=console.log}={}){
 return {
  async scheduled(controller,env){
   if(controller?.cron!==SOURCE_MONITORING_WATCHDOG_CRON)throw Error("Unexpected source-monitoring watchdog schedule");
   try{
    const tick=makeWatchdog({env,clock});
    const result=await tick();
    // Never log raw provider responses, credential values or exceptions.
    if(!["disabled","healthy","observing","alert"].includes(result?.status))throw Error("Unconfirmed watchdog result");
    log("Source-monitoring watchdog:",result.status);
    return result;
   }catch{
    throw Error("Source-monitoring watchdog tick failed");
   }
  }
 };
}
export default createMonitoringWatchdogWorker();
