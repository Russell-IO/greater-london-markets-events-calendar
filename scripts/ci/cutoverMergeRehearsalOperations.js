// Narrow GitHub operations for the isolated synthetic rehearsal only.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {REHEARSAL_BASE,REHEARSAL_REPO,assertRehearsalPR,rehearsalIntent} from "./cutoverMergeRehearsalGuards.js";
const api="https://api.github.com/repos/"+REHEARSAL_REPO;
export class RehearsalOperationError extends Error {}
const need=(ok,msg)=>{if(!ok)throw new RehearsalOperationError(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const jobs=[["ci.yml","build-test-lint"],["annual-metadata-provenance.yml","annual-metadata-provenance"]];
export function createMergeRehearsalOperations({token,intent,capture,fetchImpl=globalThis.fetch,clock=Date.now,delay=sleep}){
 const match=intent?.branch?.match(/^ops\/cutover-merge-drill-([1-9][0-9]*)-([1-9][0-9]*)-candidate$/);
 need(match&&typeof token==="string"&&token.length>0&&typeof capture==="function","Invalid rehearsal operations");
 const canonical=rehearsalIntent({runId:match[1],attempt:Number(match[2]),mainSha:intent.mainSha,baseSha:intent.baseSha,actorId:intent.actorId});
 need(Object.keys(canonical).every(k=>canonical[k]===intent[k]),"Noncanonical rehearsal intent");
 const fixed=canonical;
 let number,initial,head;
 const invalid="Deliberately invalid synthetic rehearsal marker\n";
 async function request(method,path,body,statuses=[200]){
  let res;
  try{res=await fetchImpl(api+path,{method,redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw Error("Rehearsal "+method+" transport uncertain; reconcile before retry");}
  need(statuses.includes(res.status)&&!res.headers?.get("link")?.includes('rel="next"'),"Unexpected rehearsal API HTTP "+res.status);
  return {status:res.status,data:res.status===404?null:await res.json()};
 }
 const get=async p=>(await request("GET",p)).data;
 const post=async(p,b)=>(await request("POST",p,b,[201])).data;
 const ref=()=>"/git/ref/heads/"+fixed.branch;
 async function unchanged(){
  const evidence=await capture();
  need(evidence.mainSha===fixed.mainSha&&evidence.baseSha===fixed.baseSha,"Rehearsal baseline changed");
 }
 function sameIntent(value){need(Object.keys(fixed).every(k=>value?.[k]===fixed[k]),"Unexpected rehearsal intent");}
 async function content(commit){
  const f=await get("/contents/"+fixed.path+"?ref="+commit);
  need(f.type==="file"&&f.path===fixed.path&&f.encoding==="base64"&&typeof f.content==="string","Invalid synthetic content");
  const b=Buffer.from(f.content,"base64");
  need(b.length<=1024&&b.length===f.size&&createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")===f.sha,"Synthetic content integrity mismatch");
  return b.toString("utf8");
 }
 async function validateDiff(commit,wanted){
  const d=await get("/compare/"+fixed.baseSha+"..."+commit);
  need(d.status==="ahead"&&d.behind_by===0&&d.files?.length===1&&d.files[0].filename===fixed.path&&d.files[0].status==="added"&&await content(commit)===wanted,"Unexpected synthetic candidate diff");
  return d;
 }
 async function createCommit(parent,wanted){
  const p=await get("/git/commits/"+parent);
  need(p.sha===parent&&sha(p.tree?.sha),"Invalid synthetic parent");
  const tree=await post("/git/trees",{base_tree:p.tree.sha,tree:[{path:fixed.path,mode:"100644",type:"blob",content:wanted}]});
  need(sha(tree.sha),"Invalid synthetic tree");
  const c=await post("/git/commits",{message:"Synthetic protected merge rehearsal",tree:tree.sha,parents:[parent]});
  need(sha(c.sha)&&c.parents?.length===1&&c.parents[0].sha===parent,"Invalid synthetic commit");
  await validateDiff(c.sha,wanted);
  return c.sha;
 }
 async function createInvalid(value){
  sameIntent(value);need(!initial,"Synthetic candidate already created");await unchanged();
  need((await request("GET",ref(),null,[404])).status===404,"Synthetic candidate exists");
  initial=await createCommit(fixed.baseSha,invalid);await unchanged();
  const r=await post("/git/refs",{ref:"refs/heads/"+fixed.branch,sha:initial});
  need(r.ref==="refs/heads/"+fixed.branch&&r.object?.sha===initial,"Synthetic ref unconfirmed");
  head=initial;return initial;
 }
 async function open(value,expected){
  sameIntent(value);need(!number&&initial&&expected===initial,"Unexpected synthetic open");
  await unchanged();await validateDiff(head,invalid);
  const p=await post("/pulls",{head:fixed.branch,base:REHEARSAL_BASE,title:"Synthetic protected merge rehearsal (#799)",body:"Synthetic marker only. Never merge into production main.",draft:false});
  number=assertRehearsalPR(p,fixed,head);return p;
 }
 async function readPR(n){need(number&&n===number,"Unexpected rehearsal PR number");return get("/pulls/"+n);}
 async function correct(value,expected){
  sameIntent(value);need(number&&head===initial&&expected===initial,"Unexpected synthetic correction");
  await unchanged();assertRehearsalPR(await readPR(number),fixed,initial);
  const next=await createCommit(initial,fixed.marker);await unchanged();
  need((await get(ref())).object?.sha===initial,"Synthetic branch advanced");
  const r=(await request("PATCH","/git/refs/heads/"+fixed.branch,{sha:next,force:false})).data;
  need(r.ref==="refs/heads/"+fixed.branch&&r.object?.sha===next,"Synthetic correction unconfirmed");
  head=next;return head;
 }
 async function check(file,job,expected){
  const list=await get("/actions/workflows/"+file+"/runs?event=pull_request&head_sha="+expected+"&per_page=100");
  need(Array.isArray(list.workflow_runs)&&list.total_count===list.workflow_runs.length,"Incomplete rehearsal runs");
  // GitHub can hydrate historical run PR associations with the current PR head.
  // Only accept the exact verified initial/corrected pair; the run, job and
  // check-run head SHAs must still independently equal the requested commit.
  const matches=list.workflow_runs.filter(r=>r.head_sha===expected&&r.event==="pull_request"&&r.path===".github/workflows/"+file&&r.head_repository?.id===1187438579&&r.pull_requests?.some(p=>p.number===number&&p.head?.repo?.id===1187438579&&p.head.ref===fixed.branch&&p.base?.repo?.id===1187438579&&p.base.ref===REHEARSAL_BASE&&p.base.sha===fixed.baseSha&&(p.head.sha===expected||(expected===initial&&head!==initial&&p.head.sha===head))));
  if(!matches.length)return null;
  const run=matches.sort((a,b)=>b.id-a.id)[0];
  if(run.status!=="completed")return null;
  const j=await get("/actions/runs/"+run.id+"/attempts/"+run.run_attempt+"/jobs?per_page=100");
  need(Array.isArray(j.jobs)&&j.total_count===j.jobs.length,"Incomplete rehearsal jobs");
  const matched=j.jobs.filter(x=>x.name===job);
  need(matched.length===1,"Required rehearsal job missing");
  const row=matched[0],id=row.check_run_url?.match(/^https:\/\/api\.github\.com\/repos\/SachinKainth\/greater-london-markets-events-calendar\/check-runs\/([1-9][0-9]*)$/);
  need(id&&row.run_id===run.id&&row.head_sha===expected,"Unexpected rehearsal job identity");
  const c=await get("/check-runs/"+id[1]);
  need(c.id===Number(id[1])&&c.name===job&&c.head_sha===expected&&c.app?.id===15368&&c.app.slug==="github-actions"&&c.status==="completed"&&row.status==="completed"&&row.conclusion===c.conclusion&&run.conclusion===c.conclusion,"Unexpected required check evidence");
  return c.conclusion;
 }
 async function waitChecks(n,expected,verdict){
  need(n===number&&expected===head&&((head===initial&&verdict==="failure")||(head!==initial&&verdict==="success")),"Unexpected check request");
  const end=clock()+12*60*1000;
  for(let i=0;i<72&&clock()<end;i++){
   const p=await readPR(n);
   // GitHub can briefly expose the preceding PR head after updating a ref.
   // Only tolerate the known initial head, never an unrelated revision.
   if(head!==initial&&p.head?.sha===initial){
    assertRehearsalPR(p,fixed,initial);
    await delay(10000);continue;
   }
   assertRehearsalPR(p,fixed,expected);
   const results=await Promise.all(jobs.map(([f,j])=>check(f,j,expected)));
   if(results.every(Boolean)){
    need(results[0]===verdict&&results[1]==="success","Unexpected completed rehearsal check conclusion");return;
   }
   await delay(10000);
  }
  throw Error("Rehearsal required checks timed out");
 }
 async function merge(n,expected){
  need(n===number&&(expected===initial||expected===head),"Unexpected synthetic merge identity");
  await unchanged();assertRehearsalPR(await readPR(n),fixed,head);
  await validateDiff(head,head===initial?invalid:fixed.marker);
  const r=await request("PUT","/pulls/"+n+"/merge",{sha:expected,merge_method:"squash"},[200,403,405,409]);
  return {status:r.status,merged:r.data?.merged===true};
 }
 async function proof(value,commit){
  sameIntent(value);need(sha(commit)&&number,"Invalid merge proof request");
  const p=await readPR(number);
  assertRehearsalPR(p,fixed,head,{merged:true});
  need(p.merge_commit_sha===commit,"Unexpected merged commit");
  const [c,d,body]=await Promise.all([get("/git/commits/"+commit),validateDiff(commit,fixed.marker),content(commit)]);
  return {commit:c,diff:d,content:body};
 }
 // Adopt only an explicitly pinned, still-open corrected rehearsal.
 async function adoptCorrected({prNumber,initialHead,correctedHead}){
  need(!number&&!initial&&!head&&Number.isSafeInteger(prNumber)&&prNumber>0&&sha(initialHead)&&sha(correctedHead)&&initialHead!==correctedHead,"Invalid rehearsal recovery identity");
  await unchanged();
  const p=await get("/pulls/"+prNumber);
  need(assertRehearsalPR(p,fixed,correctedHead)===prNumber,"Recovered PR identity mismatch");
  const [a,b,r]=await Promise.all([get("/git/commits/"+initialHead),get("/git/commits/"+correctedHead),get(ref())]);
  need(a.sha===initialHead&&a.parents?.length===1&&a.parents[0].sha===fixed.baseSha&&b.sha===correctedHead&&b.parents?.length===1&&b.parents[0].sha===initialHead&&r.ref==="refs/heads/"+fixed.branch&&r.object?.sha===correctedHead,"Recovered candidate ancestry mismatch");
  await validateDiff(initialHead,invalid);
  await validateDiff(correctedHead,fixed.marker);
  number=prNumber;initial=initialHead;head=correctedHead;
  const checks=await Promise.all(jobs.map(([f,j])=>check(f,j,initial)));
  need(checks[0]==="failure"&&checks[1]==="success","Original failed required check evidence unavailable");
  await unchanged();
 }
 return {capture,createInvalid,open,readPR,correct,waitChecks,merge,proof,adoptCorrected};
}
