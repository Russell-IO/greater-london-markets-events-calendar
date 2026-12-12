import {REHEARSAL_BASE,REHEARSAL_REPO,rehearsalIntent,assertRehearsalRules,assertRehearsalPR,assertRehearsalCommit} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const baseSha="a".repeat(40),headSha="b".repeat(40),mainSha="c".repeat(40),actorId=368329762;
const input={runId:"123",attempt:1,baseSha,mainSha,actorId};
const intent=rehearsalIntent(input);
const rules=[{type:"deletion"},{type:"non_fast_forward"},{type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,required_status_checks:[{context:"build-test-lint",integration_id:15368},{context:"annual-metadata-provenance",integration_id:15368}]}}];
const ruleset={target:"branch",enforcement:"active",source:REHEARSAL_REPO,bypass_actors:[],conditions:{ref_name:{include:["refs/heads/"+REHEARSAL_BASE],exclude:[]}},rules};
const branch={name:REHEARSAL_BASE,protected:true,commit:{sha:baseSha}};
const pr={number:9,user:{id:actorId},head:{repo:{id:1187438579},ref:intent.branch,sha:headSha},base:{repo:{id:1187438579},ref:REHEARSAL_BASE,sha:baseSha},draft:false,state:"open",merged:false};
const proof={commit:{sha:headSha,parents:[{sha:baseSha}]},diff:{status:"ahead",ahead_by:1,behind_by:0,files:[{filename:intent.path,status:"added"}]},content:intent.marker};
test("fixed synthetic target and exact mirrored protections",()=>{
 expect(intent.branch).toBe("ops/cutover-merge-drill-123-1-candidate");
 expect(assertRehearsalRules({branch,rules,ruleset})).toBe(baseSha);
 expect(()=>rehearsalIntent({...input,runId:"../main"})).toThrow();
 expect(()=>assertRehearsalRules({branch:{...branch,name:"main"},rules,ruleset})).toThrow();
 expect(()=>assertRehearsalRules({branch,rules,ruleset:{...ruleset,bypass_actors:[{actor_id:1}]}})).toThrow();
 expect(()=>assertRehearsalRules({branch,rules,ruleset:{...ruleset,conditions:{ref_name:{include:["~DEFAULT_BRANCH"],exclude:[]}}}})).toThrow();
 expect(()=>assertRehearsalRules({branch,rules:rules.slice(0,2),ruleset})).toThrow();
});
test("reject main target, wrong actor and mismatched head",()=>{
 expect(assertRehearsalPR(pr,intent,headSha)).toBe(9);
 expect(()=>assertRehearsalPR({...pr,base:{...pr.base,ref:"main"}},intent,headSha)).toThrow();
 expect(()=>assertRehearsalPR({...pr,user:{id:1}},intent,headSha)).toThrow();
 expect(()=>assertRehearsalPR(pr,intent,mainSha)).toThrow();
 expect(assertRehearsalPR({...pr,state:"closed",merged:true,merge_commit_sha:headSha},intent,headSha,{merged:true})).toBe(9);
});
test("single parent and exact one-file synthetic diff",()=>{
 expect(assertRehearsalCommit(proof,intent,headSha)).toBe(headSha);
 expect(()=>assertRehearsalCommit({...proof,commit:{...proof.commit,parents:[{sha:mainSha}]}},intent,headSha)).toThrow();
 expect(()=>assertRehearsalCommit({...proof,diff:{...proof.diff,files:[{filename:"config/calendar.config.js",status:"modified"}]}},intent,headSha)).toThrow();
 expect(()=>assertRehearsalCommit({...proof,content:"changed"},intent,headSha)).toThrow();
});
