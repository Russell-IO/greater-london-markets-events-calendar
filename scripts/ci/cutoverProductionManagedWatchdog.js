// Production-facing composition only. No deployment, scheduling registration,
// release writer, repository mutation or arming in this module.
import {createCutoverStore} from "./cutoverStore.js";
import {createWatchdogRunReader} from "./cutoverWatchdogReader.js";
import {assessProductionCutoverWatchdog} from "./cutoverWatchdog.js";
import {createWatchdogIncident,createWatchdogIncidentSender} from "./cutoverWatchdogIncident.js";
import {createManagedWatchdogTick} from "./cutoverManagedWatchdog.js";
const repoApi="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/";
const allowedPaths=new Set(["/repos/SachinKainth/greater-london-markets-events-calendar/contents/cutover-state/2027.json","/repos/SachinKainth/greater-london-markets-events-calendar/actions/workflows/cutover-execution.yml/runs"]);
const need=(ok,message)=>{if(!ok)throw Error(message);};

export function createManagedWatchdogReaders({token,fetchImpl=globalThis.fetch,clock=Date.now}){
 need(typeof token==="string"&&token.trim().length>0&&typeof fetchImpl==="function","Missing watchdog read configuration");
 // The existing storage module also exposes a writer. Only return its read
 // method and enforce GET at the transport boundary even if callers change.
 const githubRead=async(url,options)=>{
  const parsed=new URL(url);
  need(url.startsWith(repoApi)&&allowedPaths.has(parsed.pathname)&&options?.method==="GET"&&options.redirect==="error"&&options.body===undefined,"Disallowed watchdog repository request");
  return fetchImpl(url,{...options,headers:{...options.headers,"User-Agent":"calendar-2027-independent-watchdog"}});
 };
 const store=createCutoverStore({token,fetchImpl:githubRead});
 return {readLedger:store.read,readRuns:createWatchdogRunReader({token,fetchImpl:githubRead,clock})};
}

export function createProductionManagedWatchdog({env,fetchImpl=globalThis.fetch,clock=Date.now,send,onReadEvidence=()=>{}}){
 need(env?.CUTOVER_WATCHDOG_EXPECTED==="calendar-2027","Watchdog release expectation not configured");
 const readers=createManagedWatchdogReaders({token:env.CUTOVER_WATCHDOG_READ_TOKEN,fetchImpl,clock});
 // Emit only fixed read outcomes, after validation; never emit raw data or errors.
 const readWithEvidence=async(read,success,failure)=>{
  let value;
  try{value=await read();}catch(error){onReadEvidence(failure);throw error;}
  onReadEvidence(success(value));return value;
 };
 const readLedger=()=>readWithEvidence(readers.readLedger,value=>value.ledger.revision===0&&value.ledger.state==="planned"?"ledger-canonical-revision-zero":"ledger-validated","ledger-unverified");
 const readRuns=()=>readWithEvidence(readers.readRuns,()=>"execution-workflow-read-verified","execution-workflow-read-unverified");
 // Signal adapter creates its own POST options; no GitHub authorization header
 // or token is copied into the signal transport.
 const assess=options=>{
  const decision=assessProductionCutoverWatchdog(options);
  return {...decision,incident:createWatchdogIncident(decision,options.ledger)};
 };
 return createManagedWatchdogTick({readLedger,readRuns,assess,sendIncident:send===undefined?undefined:createWatchdogIncidentSender(send),clock,heartbeatUrl:env.CUTOVER_WATCHDOG_HEARTBEAT_URL,healthUrl:env.CUTOVER_WATCHDOG_HEALTH_URL,fetchImpl});
}
