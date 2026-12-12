// Compose authenticated GitHub workflow evidence for the cutover controller.
// No release writes, scheduling or credential configuration in this adapter.
import {CUTOVER} from "./cutoverPlan.js";
import {assessCandidate} from "./cutoverCandidate.js";
import {normalizeProduction,diagnoseProduction,normalizePrivacy,normalizePreview} from "./cutoverHostedEvidence.js";
import {createVerificationDispatcher} from "./cutoverVerificationDispatch.js";
import {createArtifactReader} from "./cutoverArtifactReader.js";
import {createGitHubEvidenceReader} from "./cutoverGitHubEvidence.js";
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
export function createCutoverVerification({token,fetchImpl=globalThis.fetch,clock=Date.now,
 dispatcher=createVerificationDispatcher({token,fetchImpl,clock}),reader=createArtifactReader({token,fetchImpl}),
 github=createGitHubEvidenceReader({token,fetchImpl}),resolvePreview,collectEvidence}){
 need(typeof resolvePreview==="function","Missing exact preview resolver");
 async function collect(kind,workflowSha,preview,timeoutMs){
  if(collectEvidence)return collectEvidence(kind,workflowSha,preview,timeoutMs);
  const ticket=await dispatcher.dispatch({kind,workflowSha,...(preview?{preview}:{})});
  await dispatcher.wait(ticket,{timeoutMs});
  return reader.read({...ticket,now:new Date(clock())});
 }
 async function verifyProduction({sha:commit,year,enabled}){
  need(sha(commit)&&typeof enabled==="boolean"&&year===(enabled?CUTOVER.targetYear:CUTOVER.previousYear),"Invalid production verification intent");
  // Independently fresh production and privacy runs, in parallel. Both must
  // finish, even if one fails, before another controller step can dispatch.
  const [production,privacy]=await Promise.allSettled([
   collect("production",commit,null,20*60*1000).then(r=>r.diagnosticOnly===true?{hosts:{},diagnostics:diagnoseProduction(r.report,{commit,year,enabled}),evidence:r.evidence}:{hosts:normalizeProduction(r.report,{commit,year,enabled}),evidence:r.evidence}),
   collect("privacy",commit,null,6*60*1000).then(r=>({privacy:normalizePrivacy(r.report,commit),evidence:r.evidence}))
  ]);
  // Do not convert an advanced main into a release verification success.
  await dispatcher.assertMain(commit);
  const output={hosts:{},privacy:{status:"failed",sha:commit},evidence:[]};
  if(production.status==="fulfilled"){
   output.hosts=production.value.hosts;
   if(production.value.diagnostics)output.diagnostics={hosts:production.value.diagnostics,evidence:production.value.evidence};
   else output.evidence.push(production.value.evidence);
  }
  if(privacy.status==="fulfilled"){output.privacy=privacy.value.privacy;output.evidence.push(privacy.value.evidence);}
  return output;
 }
 async function verifyCandidate({mode,baseSha,headSha,prNumber}){
  need(["activate","rollback"].includes(mode)&&sha(baseSha)&&sha(headSha)&&baseSha!==headSha&&Number.isSafeInteger(prNumber)&&prNumber>0,"Invalid candidate verification intent");
  const data=await github.collect({prNumber,baseSha,headSha});
  const verdict=assessCandidate({...data,mode});
  if(verdict.reason.startsWith("missing-or-ambiguous-check:")){
   const job=verdict.reason.split(":")[1];
   return {status:data.checks.filter(c=>c.job===job).length===0?"pending":"failed"};
  }
  if(verdict.reason.startsWith("check-not-passed:")){
   const job=verdict.reason.split(":")[1];
   return {status:data.checks.some(c=>c.job===job&&c.status==="pending")?"pending":"failed"};
  }
  if(verdict.reason!=="exact-hosted-preview-not-verified")return {status:"failed"};
  const enabled=mode==="activate",year=enabled?CUTOVER.targetYear:CUTOVER.previousYear;
  const target=await resolvePreview({headSha,prNumber,mode});
  if(target?.status==="pending")return {status:"pending"};
  if(target?.status!=="ready")return {status:"failed"};
  const proof=await collect("preview",baseSha,{url:target.url,sha:headSha,mode:enabled?"enabled":"disabled"},15*60*1000);
  const preview=normalizePreview(proof.report,{commit:headSha,year,enabled,url:target.url});
  const after=await github.collect({prNumber,baseSha,headSha});
  if(assessCandidate({...after,mode,preview}).status!=="ready")return {status:"failed"};
  await dispatcher.assertMain(baseSha);
  return {status:"ready",preview,evidence:proof.evidence};
 }
 return {verifyProduction,verifyCandidate};
}
