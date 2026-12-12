// External runtime composition for managed monitoring. No scheduler, release
// write credential, or provider provisioning. The expected release is
// independently configured, not obtained from GitHub's arming variable.
import {createCutoverStore,STATE_BRANCH,STATE_PATH} from "./cutoverStore.js";
import {createWatchdogRunReader} from "./cutoverWatchdogReader.js";
import {assessCutoverWatchdog} from "./cutoverWatchdog.js";
import {createManagedWatchdogTick} from "./cutoverManagedWatchdog.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const stateUrl=root+"/contents/"+STATE_PATH+"?ref="+encodeURIComponent(STATE_BRANCH);
const runPrefix=root+"/actions/workflows/cutover-execution.yml/runs?";
export function managedIndependentWatchdog({env,fetchImpl=globalThis.fetch,clock=Date.now}){
 if(env?.CUTOVER_WATCHDOG_EXPECTED!=="calendar-2027")throw Error("Watchdog release expectation not configured");
 const token=env.CUTOVER_WATCHDOG_READ_TOKEN;
 // Even if a reader is changed later, deny other repository endpoints and
 // every non-GET method. Deployment must use only a scoped read credential.
 const readOnly=(url,options)=>{
  if(options?.method!=="GET"||(url!==stateUrl&&!url.startsWith(runPrefix)))throw Error("Watchdog repository access outside read scope");
  return fetchImpl(url,options);
 };
 const store=createCutoverStore({token,fetchImpl:readOnly});
 const readRuns=createWatchdogRunReader({token,fetchImpl:readOnly,clock});
 return createManagedWatchdogTick({
  readLedger:()=>store.read(),readRuns,assess:assessCutoverWatchdog,clock,
  heartbeatUrl:env.CUTOVER_WATCHDOG_HEARTBEAT_URL,healthUrl:env.CUTOVER_WATCHDOG_HEALTH_URL,
  fetchImpl
 });
}
