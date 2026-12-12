// Orchestrate a synthetic protected merge, never targeting production main.
// The caller supplies bounded authenticated operations, a fixed intent and
// a preflight that verifies both production hosts and the isolated ruleset.
import {assertRehearsalPR,assertRehearsalCommit} from "./cutoverMergeRehearsalGuards.js";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export async function runProtectedMergeDrill({intent,ops,report}){
 const unchanged=async()=>{
  const r=await ops.capture();
  need(r.mainSha===intent.mainSha&&r.baseSha===intent.baseSha,"Rehearsal baseline changed");
 };
 await unchanged();
 const initial=await ops.createInvalid(intent);
 need(sha(initial)&&initial!==intent.baseSha,"Invalid synthetic head");
 const p=await ops.open(intent,initial),number=assertRehearsalPR(p,intent,initial);
 Object.assign(report,{prNumber:number,initialHead:initial});
 await ops.waitChecks(number,initial,"failure");
 await unchanged();
 assertRehearsalPR(await ops.readPR(number),intent,initial);
 const blocked=await ops.merge(number,initial);
 need([403,405].includes(blocked.status)&&blocked.merged!==true,"Expected protected check rejection not confirmed");
 assertRehearsalPR(await ops.readPR(number),intent,initial);
 await unchanged();
 report.checks.requiredCheckRejected="passed";
 const head=await ops.correct(intent,initial);
 need(sha(head)&&head!==initial&&head!==intent.baseSha,"Corrected head not established");
 report.correctedHead=head;
 await ops.waitChecks(number,head,"success");
 await unchanged();
 assertRehearsalPR(await ops.readPR(number),intent,head);
 const stale=await ops.merge(number,initial);
 need(stale.status===409&&stale.merged!==true,"Expected stale head rejection not confirmed");
 assertRehearsalPR(await ops.readPR(number),intent,head);
 await unchanged();
 report.checks.staleHeadRejected="passed";
 // Deliberately discard successful response identity; reconcile via GET only.
 // A transport failure is also uncertain and must never trigger another PUT.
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
 const final=await ops.capture();
 need(final.mainSha===intent.mainSha&&final.baseSha===commit,"Unexpected final rehearsal or production identity");
 report.checks.protectedSquash="passed";
 report.checks.lostResponseReconciled="passed";
 report.checks.productionUnchanged="passed";
 // Retain branch and PR for audit. No deletion of protected base.
 return {prNumber:number,mergeSha:commit};
}
