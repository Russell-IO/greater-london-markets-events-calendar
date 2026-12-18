// Read-only operator inspection entrypoint; never executes recovery writes.
// Reuses the same inspectors that the reviewed recovery operations recheck.
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
import {inspectInterruptedMonitoringEvidence} from "./sourceMonitoringInterruptedEvidence.js";
import {inspectMonitoringPendingRebase} from "./sourceMonitoringPendingRebase.js";
import {inspectAbandonedMonitoringPublication,inspectLostMonitoringSubmission} from "./sourceMonitoringPublicationAbandonment.js";
import {createMonitoringWorkerVerifier} from "./sourceMonitoringWorkerVerification.js";
import {MONITORING_STATE_BRANCH,createSharedMonitoringStore,initialSharedMonitoringFiles} from "./sourceMonitoringSharedStore.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const modes=new Set(["status","worker","interrupted","pending-rebase","abandoned","lost-submission"]);
const journalPaths=new Set(initialSharedMonitoringFiles().map(f=>"/contents/"+f.path));
export const OPERATOR_INSPECTION_MAX_READS=3500;
export function isMonitoringOperatorReadAllowed(url,branch){
 if(typeof url!=="string"||!url.startsWith(root+"/"))return false;
 const path=url.slice(root.length).split("?")[0];
 if(journalPaths.has(path))return url===root+path+"?ref="+encodeURIComponent(branch);
 return /^\/git\/(?:commits|blobs)\/[a-f0-9]{40}$/.test(path)&&url===root+path||
 /^\/git\/trees\/[a-f0-9]{40}$/.test(path)&&url===root+path+"?recursive=1"||
 url===root+"/git/ref/heads/main"||
 /^\/compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40}$/.test(path)&&url===root+path+"?per_page=1"||
 /^\/pulls\/[1-9][0-9]*$/.test(path)&&url===root+path||
 /^\/pulls\?state=all&head=SachinKainth%3Aops%2Fsource-monitoring-evidence-[a-f0-9]{40}(?:&base=main)?&per_page=100$/.test(url.slice(root.length))||
 /^\/actions\/runs\/[1-9][0-9]*(?:\/attempts\/[1-9][0-9]*)?$/.test(path)&&url===root+path||
 /^\/actions\/runs\/[1-9][0-9]*\/attempts\/[1-9][0-9]*\/jobs$/.test(path)&&url===root+path+"?per_page=100";
}
export async function inspectMonitoringOperator({mode="status",env={},fetchImpl=globalThis.fetch}={}){
 need(modes.has(mode),"Unknown operator inspection mode");
 const token=env.SOURCE_MONITORING_OPERATOR_READ_TOKEN;
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof fetchImpl==="function","Missing operator read credential");
 // A drill must be explicitly named; no silent fallback to production.
 const target=env.SOURCE_MONITORING_OPERATOR_TARGET;
 need(target==="production"||typeof target==="string"&&/^ops\/source-monitoring-storage-drill-[1-9][0-9]*-[1-9][0-9]*$/.test(target),"Explicit operator target required");
 const branch=target==="production"?MONITORING_STATE_BRANCH:target;
 let reads=0;
 const readOnly=(url,options)=>{
  need(isMonitoringOperatorReadAllowed(url,branch)&&options?.method==="GET"&&options.redirect==="error"&&options.body===undefined&&options.headers?.Authorization==="Bearer "+token,"Disallowed operator inspection request");
  need(reads<OPERATOR_INSPECTION_MAX_READS,"Operator inspection read budget exceeded");reads++;
  return fetchImpl(url,options);
 };
 const storage={token,drillBranch:target==="production"?null:branch,fetchImpl:readOnly};
 const makeStore=options=>{const store=createSharedMonitoringStore(options);return {read:store.read};};
 const opts={enabled:true,storage,makeStore};
 const status=()=>inspectMonitoringRecovery(opts);
 let report;
 if(mode==="status")report=await status();
 else if(mode==="worker"){
  const before=await status();
  need(before.lease,"No held monitoring lease");
  const verify=createMonitoringWorkerVerifier({token,fetchImpl:readOnly});
  const worker=await verify(before.lease);
  need((await status()).snapshotDigest===before.snapshotDigest,"State changed during worker inspection");
  report={status:"review-required",snapshotDigest:before.snapshotDigest,worker,recoveryAuthorized:false};
 }else{
  let requiredChecks;
  if(mode!=="interrupted"){
   try{requiredChecks=JSON.parse(env.SOURCE_MONITORING_OPERATOR_REQUIRED_CHECKS_JSON);}catch{throw Error("Missing reviewed required checks");}
   need(Array.isArray(requiredChecks)&&requiredChecks.length>0&&requiredChecks.length<=100&&requiredChecks.every(c=>typeof c==="string"&&c.length>0&&c.length<=200&&c.trim()===c)&&new Set(requiredChecks).size===requiredChecks.length,"Invalid reviewed required checks");
  }
  const publication={token,fetchImpl:readOnly,requiredChecks};
  const inspect=mode==="interrupted"?inspectInterruptedMonitoringEvidence:mode==="pending-rebase"?inspectMonitoringPendingRebase:mode==="abandoned"?inspectAbandonedMonitoringPublication:inspectLostMonitoringSubmission;
  report=await inspect({...opts,publication});
 }
 return {mode,target,githubReads:reads,report,recoveryAuthorized:false};
}
