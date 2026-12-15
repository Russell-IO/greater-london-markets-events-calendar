// Actual journal/collector rehearsal using a unique orphan branch and one read-only privacy workflow.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {setTimeout as sleep} from "node:timers/promises";
import {createVerificationJournal,verificationRequest} from "./cutoverVerificationJournal.js";
import {createDurableVerificationCollector} from "./cutoverDurableVerification.js";
import {createVerificationDispatcher} from "./cutoverVerificationDispatch.js";
import {createArtifactReader} from "./cutoverArtifactReader.js";
import {normalizePrivacy} from "./cutoverHostedEvidence.js";
const env=process.env,repo="SachinKainth/greater-london-markets-events-calendar",api="https://api.github.com/repos/"+repo;
const token=env.GH_TOKEN,run=env.GITHUB_RUN_ID,attempt=env.GITHUB_RUN_ATTEMPT,workflowSha=env.GITHUB_SHA,actorId=Number(env.CUTOVER_APP_ACTOR_ID);
const report={schemaVersion:1,scope:"Isolated orphan verification journal; one read-only strict privacy dispatch; no production state or deployment writes",status:"failed",stage:"context",checks:{}};
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
const positive=s=>/^[1-9][0-9]*$/.test(s??"");
async function request(method,path,body,status){
 const r=await fetch(api+path,{method,redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
 need(r.status===status,"Unexpected GitHub status");
 return status===404?null:r.json();
}
try{
 need(env.GITHUB_REPOSITORY===repo&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&!env.CUTOVER_ARMED&&token&&positive(run)&&positive(attempt)&&sha(workflowSha)&&Number.isSafeInteger(actorId)&&actorId>0,"Invalid context");
 const revision=Number(run)*1000+Number(attempt)*2;
 need(Number(attempt)<500&&Number.isSafeInteger(revision+1),"Invalid drill revision");
 const branch="ops/cutover-verification-drill-"+run+"-"+attempt;
 report.branch=branch;report.workflowSha=workflowSha;report.stage="orphan";
 const dispatcher=createVerificationDispatcher({token});
 await dispatcher.assertMain(workflowSha);
 await request("GET","/git/ref/heads/"+branch,null,404);
 const tree=await request("POST","/git/trees",{tree:[{path:"rehearsal-only.txt",mode:"100644",type:"blob",content:"Isolated verification journal rehearsal "+run+"-"+attempt+"\n"}]},201);
 need(sha(tree.sha),"Invalid tree");
 const root=await request("POST","/git/commits",{message:"Isolated verification journal rehearsal "+run,tree:tree.sha,parents:[]},201);
 need(sha(root.sha),"Invalid root");
 const ref=await request("POST","/git/refs",{ref:"refs/heads/"+branch,sha:root.sha},201);
 need(ref.ref==="refs/heads/"+branch&&ref.object?.sha===root.sha,"Unexpected branch");
 report.checks.isolatedBranch="passed";
 let puts=0,dispatches=0,dropWrite=false,dropDispatch=true,recoveries=0;
 // A second transport guard confines every journal operation to the unique orphan.
 const transport=async(url,options)=>{
  const u=new URL(url);
  need(u.origin==="https://api.github.com"&&u.pathname.startsWith("/repos/"+repo+"/contents/cutover-state/verification/")&&/\/[a-f0-9]{64}\.json$/.test(u.pathname),"Unexpected journal path");
  if(options.method==="GET")need(u.searchParams.get("ref")===branch,"Unexpected journal read branch");
  else{need(options.method==="PUT"&&JSON.parse(options.body).branch===branch,"Unexpected journal write branch");puts++;}
  const response=await fetch(url,options);
  if(options.method==="PUT"&&dropWrite&&response.ok){dropWrite=false;throw Error("Injected lost journal acknowledgement");}
  return response;
 };
 const makeJournal=()=>createVerificationJournal({token,drillBranch:branch,fetchImpl:transport});
 const reader=createArtifactReader({token});
 const wrapped={
  ...dispatcher,
  dispatch:async intent=>{
   dispatches++;
   const ticket=await dispatcher.dispatch(intent);
   report.dispatchedRunId=ticket.runId;
   if(dropDispatch){
    dropDispatch=false;
    // Wait for visibility only, then discard the acknowledged ticket at the
    // collector boundary. This tests recovery once GitHub exposes the run.
    let visible=null;
    for(const ms of [0,1000,2000,4000,8000]){
     if(ms)await sleep(ms);
     visible=await dispatcher.recover({...ticket,actorId});if(visible)break;
    }
    need(visible?.runId===ticket.runId,"Dispatch visibility unresolved");
    throw Error("Injected lost dispatch acknowledgement");
   }
   return ticket;
  },
  recover:async intent=>{recoveries++;return dispatcher.recover(intent);}
 };
 const makeCollector=(rev)=>createDurableVerificationCollector({journal:makeJournal(),dispatcher:wrapped,reader,actorId,revision:rev,attempt:1,maxAttempts:1});
 const id=verificationRequest({kind:"privacy",workflowSha,revision,attempt:1}).requestId;
 report.stage="collect";report.requestId=id;
 const first=await makeCollector(revision)("privacy",workflowSha,null,6*60*1000);
 need(normalizePrivacy(first.report,workflowSha).status==="passed"&&first.evidence.runId===report.dispatchedRunId&&dispatches===1&&recoveries>=1&&puts===2,"Unexpected first collection");
 report.checks.lostDispatchRecovered="passed";
 report.evidence=first.evidence;
 report.stage="restart";
 const original=await makeJournal().read(id);
 const second=await makeCollector(revision)("privacy",workflowSha,null,6*60*1000);
 const after=await makeJournal().read(id);
 need(original.record.runId===first.evidence.runId&&after.blobSha===original.blobSha&&second.evidence.runId===first.evidence.runId&&second.evidence.digest===first.evidence.digest&&dispatches===1&&puts===2,"Restart changed evidence or wrote twice");
 report.checks.restartNoDuplicateDispatch="passed";
 let conflict=false;
 try{await makeJournal().recordRun(id,first.evidence.runId+1);}catch(e){conflict=e.message==="Conflicting verification run ID";}
 need(conflict&&puts===2,"Conflicting run accepted");
 report.checks.conflictingRunRejected="passed";
 report.stage="uncertain-reservation";
 const uncertainId=verificationRequest({kind:"privacy",workflowSha,revision:revision+1,attempt:1}).requestId;
 dropWrite=true;
 for(let i=0;i<2;i++){
  let blocked=false;
  try{await makeCollector(revision+1)("privacy",workflowSha,null,1000);}catch(e){blocked=e.message==="Verification dispatch uncertain; reconcile or escalate";}
  need(blocked&&dispatches===1&&puts===3,"Uncertain reservation permitted duplicate write or dispatch");
 }
 const pending=await makeJournal().read(uncertainId);
 need(pending.record.runId===null&&!dropWrite,"Uncertain reservation not preserved");
 report.checks.lostReservationNoDispatch="passed";
 await dispatcher.assertMain(workflowSha);
 report.checks.mainUnchanged="passed";
 Object.assign(report,{status:"passed",stage:"completed",dispatches,puts,recoveries,uncertainId});
 // Retain isolated synthetic evidence for review; no production state touched.
}catch{report.error="Isolated verification drill failed at recorded stage; inspect sanitized report and exact child run";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
