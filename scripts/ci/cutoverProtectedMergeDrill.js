// Orchestrate a synthetic protected merge, never targeting production main.
// The caller supplies bounded authenticated operations, a fixed intent and
// a preflight that verifies both production hosts and the isolated ruleset.
import {assertRehearsalPR,assertRehearsalCommit} from "./cutoverMergeRehearsalGuards.js";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export async function runProtectedMergeDrill({intent,ops,report,recovery=null}){
 const baseline=await ops.capture();
 const hosts=r=>{
  const result={};
  for(const name of ["pages","cloudflare"]){
   const h=r?.hosts?.[name];
   need(h?.sha===intent.mainSha&&typeof h.deployedAt==="string"&&/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} UTC$/.test(h.deployedAt),"Incomplete production deployment identity");
   result[name]={sha:h.sha,deployedAt:h.deployedAt};
  }
  return result;
 };
 const before=hosts(baseline);
 const assertUnchanged=(r,base)=>{
  need(r.mainSha===intent.mainSha&&r.baseSha===base&&r.rulesetId===baseline.rulesetId,"Rehearsal baseline changed");
  need(JSON.stringify(hosts(r))===JSON.stringify(before),"Production deployment identity changed");
 };
 need(Number.isSafeInteger(baseline.rulesetId)&&baseline.rulesetId>0,"Missing rehearsal ruleset ID");
 assertUnchanged(baseline,intent.baseSha);
 report.baseline={mainSha:baseline.mainSha,baseSha:baseline.baseSha,rulesetId:baseline.rulesetId,hosts:before};
 const unchanged=async()=>assertUnchanged(await ops.capture(),intent.baseSha);
 let initial,number,head;
 if(recovery){
  report.phase="adopt-corrected";
  need(recovery.requiredCheckRejected==="passed"&&Number.isSafeInteger(recovery.priorRunId)&&recovery.priorRunId>0,"Missing prior protected rejection evidence");
  await ops.adoptCorrected(recovery);
  ({initialHead:initial,prNumber:number,correctedHead:head}=recovery);
  Object.assign(report,{priorRunId:recovery.priorRunId,prNumber:number,initialHead:initial,correctedHead:head});
  report.checks.requiredCheckRejected="passed-prior-run";
 }else{
 report.phase="negative-check";
 initial=await ops.createInvalid(intent);
 need(sha(initial)&&initial!==intent.baseSha,"Invalid synthetic head");
 const p=await ops.open(intent,initial);number=assertRehearsalPR(p,intent,initial);
 Object.assign(report,{prNumber:number,initialHead:initial});
 await ops.waitChecks(number,initial,"failure");
 await unchanged();
 assertRehearsalPR(await ops.readPR(number),intent,initial);
 const blocked=await ops.merge(number,initial);
 need([403,405].includes(blocked.status)&&blocked.merged!==true,"Expected protected check rejection not confirmed");
 assertRehearsalPR(await ops.readPR(number),intent,initial);
 await unchanged();
 report.checks.requiredCheckRejected="passed";
 report.phase="correct-marker";
 head=await ops.correct(intent,initial);
 need(sha(head)&&head!==initial&&head!==intent.baseSha,"Corrected head not established");
 report.correctedHead=head;
 }
 report.phase="corrected-checks";
 await ops.waitChecks(number,head,"success");
 await unchanged();
 assertRehearsalPR(await ops.readPR(number),intent,head);
 report.phase="stale-head-rejection";
 const stale=await ops.merge(number,initial);
 need(stale.status===409&&stale.merged!==true,"Expected stale head rejection not confirmed");
 assertRehearsalPR(await ops.readPR(number),intent,head);
 await unchanged();
 report.checks.staleHeadRejected="passed";
 // Deliberately discard successful response identity; reconcile via GET only.
 // A transport failure is also uncertain and must never trigger another PUT.
 report.phase="protected-squash";
 let responseLost=false;
 try{
  const result=await ops.merge(number,head);
  responseLost=result.status===200&&result.merged===true;
 }catch{/* Reconcile read-only; never repeat merge. */}
 const merged=await ops.readPR(number);
 assertRehearsalPR(merged,intent,head,{merged:true});
 const commit=assertRehearsalCommit(await ops.proof(intent,merged.merge_commit_sha),intent,merged.merge_commit_sha);
 report.mergeSha=commit;
 need(responseLost,"Actual merge succeeded but injected lost response not demonstrated");
 report.phase="final-isolation";
 const final=await ops.capture();
 assertUnchanged(final,commit);
 report.final={mainSha:final.mainSha,baseSha:final.baseSha,rulesetId:final.rulesetId,hosts:hosts(final)};
 report.checks.protectedSquash="passed";
 report.checks.lostResponseReconciled="passed";
 report.checks.productionUnchanged="passed";
 // Retain branch and PR for audit. No deletion of protected base.
 return {prNumber:number,mergeSha:commit};
}
