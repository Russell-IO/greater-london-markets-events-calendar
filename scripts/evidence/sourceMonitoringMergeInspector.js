// Read-only verification of protected squash-merge facts. The required
// check names must come from independently reviewed repository policy.
import {Buffer} from "node:buffer";
const repo="SachinKainth/greater-london-markets-events-calendar";
const root="https://api.github.com/repos/"+repo;
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function createMonitoringMergeInspector({token,requiredChecks,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&Array.isArray(requiredChecks)&&requiredChecks.length>0&&requiredChecks.every(c=>typeof c==="string"&&c.trim()===c&&c.length>0)&&new Set(requiredChecks).size===requiredChecks.length,"Invalid merge inspection controls");
 const required=[...requiredChecks];
 async function get(path){
  const response=await fetchImpl(root+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  need(response.status===200,"Merge inspection read failed");
  const reader=response.body?.getReader();need(reader,"Missing merge inspection response");
  let size=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=4*1024*1024,"Merge inspection response too large");chunks.push(Buffer.from(value));}
   return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 async function inspectMerge(number){
  need(Number.isSafeInteger(number)&&number>0,"Invalid publication PR number");
  const pr=await get("/pulls/"+number);
  need(pr.number===number&&sha(pr.head?.sha)&&pr.head.ref==="ops/source-monitoring-evidence-"+pr.head.sha&&pr.head.repo?.full_name===repo&&pr.base?.ref==="main"&&pr.base.repo?.full_name===repo,"Publication PR identity mismatch");
  if(pr.state==="open"&&pr.merged===false)return {state:"open",merged:false};
  if(pr.state==="closed"&&pr.merged===false)return {state:"closed",merged:false};
  need(pr.state==="closed"&&pr.merged===true&&sha(pr.merge_commit_sha),"Unconfirmed publication merge");
  const commit=await get("/git/commits/"+pr.merge_commit_sha);
  need(commit.sha===pr.merge_commit_sha&&Array.isArray(commit.parents)&&commit.parents.length===1&&sha(commit.parents[0].sha),"Expected protected squash merge");
  const checks=await get("/commits/"+pr.head.sha+"/check-runs?filter=latest&per_page=100");
  need(Array.isArray(checks.check_runs)&&checks.total_count===checks.check_runs.length&&checks.total_count<=100,"Incomplete publication checks");
  for(const name of required){
   const matching=checks.check_runs.filter(c=>c.name===name);
   need(matching.length===1&&matching[0].head_sha===pr.head.sha&&matching[0].app?.slug==="github-actions"&&matching[0].status==="completed"&&matching[0].conclusion==="success","Required publication check not confirmed");
  }
  return {state:"closed",merged:true,baseBranch:"main",headCommit:pr.head.sha,baseCommit:commit.parents[0].sha,mergeCommit:commit.sha,requiredChecksPassed:true};
 }
 // A known proposal can be abandoned only after exact, closed-unmerged
 // PR identity and the complete deterministic-branch PR list agree.
 async function inspectAbandoned({prNumber,headCommit}){
  need(Number.isSafeInteger(prNumber)&&prNumber>0&&sha(headCommit),"Invalid abandoned publication identity");
  const branch="ops/source-monitoring-evidence-"+headCommit;
  const exact=pr=>pr?.number===prNumber&&pr.head?.sha===headCommit&&pr.head.ref===branch&&pr.head.repo?.full_name===repo&&pr.base?.ref==="main"&&pr.base.repo?.full_name===repo&&pr.state==="closed"&&pr.merged===false&&pr.merged_at===null&&typeof pr.closed_at==="string"&&Number.isFinite(Date.parse(pr.closed_at));
  const pr=await get("/pulls/"+prNumber);
  need(exact(pr),"Publication PR not confirmed abandoned");
  const matches=await get("/pulls?state=all&head="+encodeURIComponent("SachinKainth:"+branch)+"&base=main&per_page=100");
  // List entries do not necessarily include the merged boolean.
  need(Array.isArray(matches)&&matches.length===1&&matches[0].number===prNumber&&matches[0].head?.sha===headCommit&&matches[0].head.ref===branch&&matches[0].head.repo?.full_name===repo&&matches[0].base?.ref==="main"&&matches[0].base.repo?.full_name===repo&&matches[0].state==="closed"&&matches[0].merged_at===null&&matches[0].closed_at===pr.closed_at,"Ambiguous abandoned publication PR history");
  const confirmed=await get("/pulls/"+prNumber);
  need(exact(confirmed)&&confirmed.closed_at===pr.closed_at,"Publication PR changed during inspection");
  return {prNumber,headCommit,closedAt:pr.closed_at};
 }
 // All PR states and target branches matter. A successful empty result,
 // not a failed lookup or missing ref, is required for absence evidence.
 async function inspectUnsubmitted({headCommit}){
  need(sha(headCommit),"Invalid unsubmitted publication identity");
  const branch="ops/source-monitoring-evidence-"+headCommit;
  const matches=await get("/pulls?state=all&head="+encodeURIComponent("SachinKainth:"+branch)+"&per_page=100");
  need(Array.isArray(matches)&&matches.length===0,"Unsubmitted proposal has a PR or ambiguous history");
  return {headCommit,prNumber:null,closedAt:null};
 }
 // Recover a lost submission checkpoint, not proof of publication.
 // Inspect every target and state for the deterministic proposal branch.
 async function inspectExistingSubmission({headCommit}){
  need(sha(headCommit),"Invalid existing submission identity");
  const branch="ops/source-monitoring-evidence-"+headCommit;
  const exact=pr=>Number.isSafeInteger(pr?.number)&&pr.number>0&&pr.head?.sha===headCommit&&pr.head.ref===branch&&pr.head.repo?.full_name===repo&&pr.base?.ref==="main"&&pr.base.repo?.full_name===repo&&["open","closed"].includes(pr.state);
  const matches=await get("/pulls?state=all&head="+encodeURIComponent("SachinKainth:"+branch)+"&per_page=100");
  need(Array.isArray(matches)&&matches.length===1&&exact(matches[0]),"Existing submission missing or ambiguous");
  const listed=matches[0],pr=await get("/pulls/"+listed.number);
  need(exact(pr)&&pr.number===listed.number&&pr.state===listed.state&&typeof pr.merged==="boolean"&&(!pr.merged||pr.state==="closed")&&pr.merged_at===listed.merged_at&&(pr.merged?typeof pr.merged_at==="string"&&sha(pr.merge_commit_sha):pr.merged_at===null),"Existing submission identity changed");
  return {prNumber:pr.number,headCommit,state:pr.state,merged:pr.merged,mergeCommit:pr.merged?pr.merge_commit_sha:null};
 }
 async function isAncestor(ancestor,head){
  need(sha(ancestor)&&sha(head),"Invalid ancestry commit");
  if(ancestor===head)return true;
  const result=await get("/compare/"+ancestor+"..."+head+"?per_page=1");
  return result.status==="ahead"&&result.merge_base_commit?.sha===ancestor&&result.base_commit?.sha===ancestor&&result.behind_by===0&&Number.isSafeInteger(result.ahead_by)&&result.ahead_by>0;
 }
 return {inspectMerge,isAncestor,inspectAbandoned,inspectUnsubmitted,inspectExistingSubmission};
}
