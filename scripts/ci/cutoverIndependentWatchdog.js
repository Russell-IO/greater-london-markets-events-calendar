// Independently hosted watchdog composition. Only repository GET requests.
// The scheduler and secondary email gateway are external owner configuration.
import {createCutoverStore} from "./cutoverStore.js";
import {createWatchdogRunReader} from "./cutoverWatchdogReader.js";
import {assessCutoverWatchdog} from "./cutoverWatchdog.js";
import {createWatchdogTick} from "./cutoverWatchdogTick.js";
import {createCutoverEmailTransport} from "./cutoverEmailTransport.js";
export function independentWatchdog({env,fetchImpl=globalThis.fetch,clock=Date.now}){
 if(env.CUTOVER_WATCHDOG_EXPECTED!=="calendar-2027")throw Error("Watchdog release expectation not configured");
 // The external expectation is intentionally independent of the Actions
 // arming variable; a missing Actions run must still raise an alert.
 const token=env.CUTOVER_WATCHDOG_READ_TOKEN;
 const store=createCutoverStore({token,fetchImpl});
 const readRuns=createWatchdogRunReader({token,fetchImpl,clock});
 const send=createCutoverEmailTransport({endpoint:env.CUTOVER_WATCHDOG_EMAIL_ENDPOINT,token:env.CUTOVER_WATCHDOG_EMAIL_TOKEN,recipient:env.CUTOVER_WATCHDOG_EMAIL_RECIPIENT,fetchImpl});
 return createWatchdogTick({readLedger:()=>store.read(),readRuns,assess:assessCutoverWatchdog,send,clock,armed:true});
}
