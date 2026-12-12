// Pure identity and isolation checks for the synthetic protected merge drill.
// This is not the production cutover writer and performs no network operations.
export const REHEARSAL_BASE="ops/cutover-merge-rehearsal";
export const REHEARSAL_REPO="SachinKainth/greater-london-markets-events-calendar";
const repoId=1187438579;
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const required=["annual-metadata-provenance","build-test-lint"];
export function rehearsalIntent({runId,attempt,mainSha,baseSha,actorId}){
 need(/^[1-9][0-9]*$/.test(runId??"")&&typeof runId==="string"&&positive(attempt)&&sha(mainSha)&&sha(baseSha)&&positive(actorId),"Invalid rehearsal intent");
 const suffix=runId+"-"+attempt;
 return {mainSha,baseSha,actorId,branch:"ops/cutover-merge-drill-"+suffix+"-candidate",path:".cutover-merge-drill-"+suffix+".txt",marker:"Synthetic cutover merge rehearsal "+suffix+"\n"};
}
export function assertRehearsalRules({branch,rules,ruleset}){
 need(branch?.name===REHEARSAL_BASE&&branch.protected===true&&sha(branch.commit?.sha),"Rehearsal branch not protected");
 need(ruleset?.target==="branch"&&ruleset.enforcement==="active"&&ruleset.source===REHEARSAL_REPO&&Array.isArray(ruleset.bypass_actors)&&ruleset.bypass_actors.length===0,"Rehearsal ruleset or bypass identity unverified");
 const conditions=ruleset.conditions?.ref_name;
 need(conditions?.include?.length===1&&conditions.include[0]==="refs/heads/"+REHEARSAL_BASE&&Array.isArray(conditions.exclude)&&conditions.exclude.length===0,"Ruleset not limited to rehearsal branch");
 function mirror(rows){
  need(Array.isArray(rows)&&rows.some(r=>r.type==="deletion")&&rows.some(r=>r.type==="non_fast_forward"),"Missing rehearsal branch protections");
  const matches=rows.filter(r=>r.type==="required_status_checks");
  need(matches.length===1&&matches[0].parameters?.strict_required_status_checks_policy===true&&matches[0].parameters?.do_not_enforce_on_create===false,"Missing strict rehearsal checks");
  const checks=matches[0].parameters.required_status_checks;
  need(Array.isArray(checks)&&checks.length===required.length&&checks.every(c=>c.integration_id===15368)&&checks.map(c=>c.context).sort().join(",")===required.join(","),"Rehearsal check identity mismatch");
 }
 mirror(ruleset.rules);mirror(rules);
 return branch.commit.sha;
}
export function assertRehearsalPR(pr,intent,headSha,{merged=false}={}){
 need(positive(pr?.number)&&sha(headSha)&&pr.user?.id===intent.actorId&&pr.head?.repo?.id===repoId&&pr.base?.repo?.id===repoId&&pr.head.ref===intent.branch&&pr.head.sha===headSha&&pr.base.ref===REHEARSAL_BASE&&pr.draft===false,"Unexpected rehearsal PR identity");
 need(merged?pr.state==="closed"&&pr.merged===true&&sha(pr.merge_commit_sha):pr.state==="open"&&pr.merged===false&&pr.base.sha===intent.baseSha,"Unexpected rehearsal PR state");
 return pr.number;
}
export function assertRehearsalCommit({commit,diff,content},intent,commitSha){
 need(sha(commitSha)&&commit?.sha===commitSha&&commit.parents?.length===1&&commit.parents[0].sha===intent.baseSha,"Unexpected rehearsal commit parent");
 need(diff?.status==="ahead"&&diff.ahead_by===1&&diff.behind_by===0&&Array.isArray(diff.files)&&diff.files.length===1&&diff.files[0].filename===intent.path&&diff.files[0].status==="added","Unexpected rehearsal commit diff");
 need(content===intent.marker,"Unexpected synthetic file content");
 return commitSha;
}
