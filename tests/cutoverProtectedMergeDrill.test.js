import {runProtectedMergeDrill} from "../scripts/ci/cutoverProtectedMergeDrill.js";
import {rehearsalIntent,REHEARSAL_BASE} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const mainSha="a".repeat(40),baseSha="b".repeat(40),initial="c".repeat(40),head="d".repeat(40),mergeSha="e".repeat(40),actorId=368329762;
const intent=rehearsalIntent({runId:"123",attempt:1,mainSha,baseSha,actorId});
function fixture(mode="ok",recovery=null){
 let current=recovery?head:initial,merged=false,merges=recovery?1:0,base=baseSha;const calls=[],report={checks:{}};
 const pr=()=>({number:9,user:{id:actorId},head:{repo:{id:1187438579},ref:intent.branch,sha:current},base:{repo:{id:1187438579},ref:REHEARSAL_BASE,sha:baseSha},draft:false,state:merged?"closed":"open",merged,merge_commit_sha:merged?mergeSha:null});
 const ops={
  capture:async()=>({mainSha:mode==="drift"?head:mainSha,baseSha:base,rulesetId:mode==="ruleset-drift"&&merges>0?322:321,hosts:{pages:{sha:mainSha,deployedAt:mode==="redeployed"&&merged?"2026-12-12 22:01 UTC":"2026-12-12 22:00 UTC"},cloudflare:{sha:mainSha,deployedAt:"2026-12-12 22:00 UTC"}}}),
  createInvalid:async()=>{if(recovery)throw Error("must not create");return initial;},open:async()=>pr(),readPR:async()=>pr(),adoptCorrected:async r=>{expect(r).toEqual(recovery);},
  waitChecks:async(number,sha,verdict)=>{calls.push([number,sha,verdict]);if(mode==="check-error")throw Error("checks unavailable");},
  correct:async()=>{current=head;return head;},
  merge:async()=>{merges++;if(merges===1)return {status:mode==="wrong-rejection"?500:405};if(merges===2)return {status:mode==="wrong-stale"?405:409};merged=true;base=mergeSha;if(mode==="transport")throw Error("lost");return {status:200,merged:true};},
  proof:async()=>({commit:{sha:mergeSha,parents:[{sha:mode==="wrong-parent"?mainSha:baseSha}]},diff:{status:"ahead",ahead_by:1,behind_by:0,files:[{filename:intent.path,status:"added"}]},content:intent.marker})
 };
 return {run:()=>runProtectedMergeDrill({intent,ops,report,recovery}),merges:()=>merges,calls,report};
}
test("exact failed check then green check, stale head refusal and reconciled merge",async()=>{
 const f=fixture();await expect(f.run()).resolves.toEqual({prNumber:9,mergeSha});expect(f.calls).toEqual([[9,initial,"failure"],[9,head,"success"]]);expect(f.merges()).toBe(3);expect(f.report.checks.productionUnchanged).toBe("passed");
});
test.each([["drift",0],["check-error",0],["wrong-rejection",1],["wrong-stale",2],["wrong-parent",3],["transport",3],["redeployed",3],["ruleset-drift",1]])("fail closed without repeating writes: %s",async(mode,count)=>{const f=fixture(mode);await expect(f.run()).rejects.toThrow();expect(f.merges()).toBe(count);});

test("resume corrected candidate without creating another PR or repeating negative merge",async()=>{
 const recovery={priorRunId:123,prNumber:9,initialHead:initial,correctedHead:head,requiredCheckRejected:"passed"};
 const f=fixture("ok",recovery);
 await expect(f.run()).resolves.toEqual({prNumber:9,mergeSha});
 expect(f.calls).toEqual([[9,head,"success"]]);
 expect(f.merges()).toBe(3);
 expect(f.report.checks.requiredCheckRejected).toBe("passed-prior-run");
 expect(f.report.priorRunId).toBe(123);
});
test("no resume without prior protected rejection evidence",async()=>{
 const f=fixture("ok",{priorRunId:123,prNumber:9,initialHead:initial,correctedHead:head});
 await expect(f.run()).rejects.toThrow("Missing prior");
 expect(f.merges()).toBe(1);
});
