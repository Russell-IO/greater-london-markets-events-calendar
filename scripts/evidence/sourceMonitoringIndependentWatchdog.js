// Read-only composition for a separately hosted, explicitly armed watchdog.
// No deployment, scheduling, credentials provisioning or recovery mutations.
import {createSharedMonitoringStore,MONITORING_STATE_BRANCH,initialSharedMonitoringFiles} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {createMonitoringHealthRunReader} from "./sourceMonitoringHealthRunReader.js";
import {createMonitoringHealthTick} from "./sourceMonitoringHealthSignals.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/";
const runList="actions/workflows/source-monitoring.yml/runs";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export const MONITORING_WATCHDOG_MAX_GITHUB_READS=24;
const tokenOk=v=>typeof v==="string"&&v.length>0&&v.length<=1024&&!/\s/.test(v);
const paths=new Set(initialSharedMonitoringFiles().map(f=>"contents/"+f.path));

function permitted(url){
 if(typeof url!=="string"||!url.startsWith(root))return false;
 const parsed=new URL(url),path=url.slice(root.length).split("?")[0];
 if(parsed.hash||parsed.username||parsed.password)return false;
 if(paths.has(path))return url===root+path+"?ref="+encodeURIComponent(MONITORING_STATE_BRANCH);
 if(path===runList){
  const q=parsed.searchParams;
  const created=q.get("created");
  return [...q.keys()].sort().join(",")==="branch,created,event,per_page"&&q.get("branch")==="main"&&q.get("event")==="schedule"&&q.get("per_page")==="20"&&typeof created==="string"&&/^>=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(created);
 }
 return /^actions\/runs\/[1-9][0-9]*\/attempts\/[1-9][0-9]*\/jobs$/.test(path)&&parsed.search==="?per_page=100";
}
export function createIndependentMonitoringWatchdog({env,fetchImpl=globalThis.fetch,clock=Date.now}={}){
 const enabled=env?.SOURCE_MONITORING_WATCHDOG_ENABLED;
 need(enabled===undefined||enabled===""||enabled==="false"||enabled==="true","Invalid source-monitoring watchdog activation");
 if(enabled!=="true")return async()=>({status:"disabled",reason:"not-armed"});
 need(env.SOURCE_MONITORING_WATCHDOG_EXPECTED==="calendar-source-monitoring-pilot"&&tokenOk(env.SOURCE_MONITORING_WATCHDOG_READ_TOKEN)&&typeof fetchImpl==="function"&&typeof clock==="function","Invalid independent monitoring watchdog configuration");
 const armed=env.SOURCE_MONITORING_WATCHDOG_ARMED_AT,armedAt=Date.parse(armed);
 need(typeof armed==="string"&&Number.isSafeInteger(armedAt)&&armedAt>=0&&new Date(armedAt).toISOString()===armed,"Invalid independent watchdog activation timestamp");
 const token=env.SOURCE_MONITORING_WATCHDOG_READ_TOKEN;
 const healthUrl=env.SOURCE_MONITORING_WATCHDOG_HEALTH_URL,heartbeatUrl=env.SOURCE_MONITORING_WATCHDOG_HEARTBEAT_URL;
 // Only the fixed Healthchecks endpoints may receive POSTs, never a GitHub
 // credential. Readers receive a separate GET-only guarded transport.
 const signalFetch=(url,options)=>{
  need([healthUrl,healthUrl+"/fail",heartbeatUrl].includes(url)&&options?.method==="POST"&&options.redirect==="error"&&options.headers?.Authorization===undefined&&Object.keys(options.headers??{}).every(k=>k==="Content-Type"),"Disallowed monitoring health signal");
  return fetchImpl(url,options);
 };
 return async function tick(){
  let reads=0;
  const readOnly=(url,options)=>{
   need(permitted(url)&&options?.method==="GET"&&options.redirect==="error"&&options.body===undefined&&options.headers?.Authorization==="Bearer "+token,"Disallowed watchdog repository request");
   need(reads<MONITORING_WATCHDOG_MAX_GITHUB_READS,"Monitoring watchdog read budget exceeded");
   reads++;
   return fetchImpl(url,options);
  };
  const readRecovery=()=>inspectMonitoringRecovery({enabled:true,storage:{token},makeStore:({kind})=>{
   const store=createSharedMonitoringStore({kind,token,fetchImpl:readOnly});
   return {read:store.read};
  }});
  const readRuns=({now})=>createMonitoringHealthRunReader({token,clock:()=>now,fetchImpl:readOnly})();
  const run=createMonitoringHealthTick({enabled:true,armedAt,readRecovery,readRuns,healthUrl,heartbeatUrl,clock,fetchImpl:signalFetch});
  return run();
 };
}
