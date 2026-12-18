// Hosted storage drill: real GitHub CAS, synthetic observations of failure.
// Never touches production state, canonical evidence, source sites or email.
import {initializeMonitoringDrill} from "./sourceMonitoringStateInitialization.js";
import {createSharedMonitoringStore,createSharedMonitoringLease,initialSharedMonitoringFiles} from "./sourceMonitoringSharedStore.js";
import {inspectMonitoringRecovery} from "./sourceMonitoringRecoveryReport.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const id=v=>typeof v==="string"&&/^[1-9][0-9]{0,15}$/.test(v);
export async function rehearseMonitoringStorage({env={},fetchImpl=globalThis.fetch,clock=Date.now}={}){
 need(env.GITHUB_ACTIONS==="true"&&env.GITHUB_REPOSITORY==="SachinKainth/greater-london-markets-events-calendar"&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_EVENT_NAME==="workflow_dispatch"&&sha(env.GITHUB_SHA)&&id(env.GITHUB_RUN_ID)&&id(env.GITHUB_RUN_ATTEMPT),"Untrusted storage rehearsal invocation");
 need(env.SOURCE_MONITORING_DRILL_APPROVED==="true"&&env.SOURCE_MONITORING_DRILL_DEPLOY_EXCLUDED==="true","Explicit isolated branch and deployment exclusion review required");
 const token=env.SOURCE_MONITORING_DRILL_TOKEN;
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token),"Missing isolated rehearsal credential");
 const branch="ops/source-monitoring-storage-drill-"+env.GITHUB_RUN_ID+"-"+env.GITHUB_RUN_ATTEMPT;
 const holder="drill:"+env.GITHUB_RUN_ID+":"+env.GITHUB_RUN_ATTEMPT;
 const files=initialSharedMonitoringFiles(),paths=new Set(files.map(f=>"/contents/"+f.path));
 let calls=0,writes=0,inject=false,lostResponse=false;
 const guarded=async(url,options)=>{
  need(typeof url==="string"&&url.startsWith(root+"/")&&options?.redirect==="error"&&options.headers?.Authorization==="Bearer "+token,"Disallowed storage rehearsal transport");
  const p=url.slice(root.length),method=options.method;
  let allowed=false;
  if(method==="GET")allowed=p==="/git/ref/heads/"+branch||/^\/git\/commits\/[a-f0-9]{40}$/.test(p)||/^\/git\/trees\/[a-f0-9]{40}\?recursive=1$/.test(p)||[...paths].some(path=>p===path+"?ref="+encodeURIComponent(branch));
  if(method==="POST"){
   const b=JSON.parse(options.body);
   allowed=p==="/git/trees"&&JSON.stringify(b)===JSON.stringify({tree:files.map(f=>({...f,mode:"100644",type:"blob"}))})||
    p==="/git/commits"&&Array.isArray(b.parents)&&b.parents.length===0&&sha(b.tree)||
    p==="/git/refs"&&b.ref==="refs/heads/"+branch&&sha(b.sha);
  }
  if(method==="PUT"){
   const b=JSON.parse(options.body);
   allowed=paths.has(p)&&b.branch===branch&&sha(b.sha);
  }
  need(allowed&&calls<100&&(method==="GET"||writes<12),"Storage rehearsal request outside scope or budget");
  calls++;if(method!=="GET")writes++;
  const response=await fetchImpl(url,options);
  if(inject&&method==="PUT"&&p==="/contents/source-monitoring-state/requests.json"&&response.ok){
   inject=false;lostResponse=true;await response.body?.cancel();throw Error("Synthetic lost acknowledgement after successful remote write");
  }
  return response;
 };
 const initialized=await initializeMonitoringDrill({enabled:true,branch,token,fetchImpl:guarded});
 const storage={token,drillBranch:branch,fetchImpl:guarded};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage});
 const initial=await inspect();
 need(initial.status==="no-observed-blocker"&&Object.values(initial.snapshots).every(s=>s.revision===0),"Initial drill journals not empty");
 const lease=createSharedMonitoringLease({...storage,holder,clock});
 await lease.withLease(async({assertOwned})=>{
  const competing=createSharedMonitoringLease({...storage,holder:holder+":competitor",clock});
  let entered=false,blocked=false;
  try{await competing.withLease(async()=>{entered=true;});}catch(e){blocked=e.message==="Monitoring lease already held";}
  need(blocked&&!entered,"Concurrent lease was not blocked");
  await assertOwned();
  const requests=createSharedMonitoringStore({...storage,kind:"requests"});
  const before=await requests.read();
  const event={at:clock(),hostname:"example.invalid",kind:"source",reservationId:holder+":0",runId:holder,sourceId:"source:https://example.invalid/synthetic-drill"};
  inject=true;
  const saved=await requests.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event});
  need(lostResponse&&saved.reconciled===true&&saved.state.journal.revision===1&&saved.state.journal.state.rows.length===1,"Lost acknowledgement not reconciled");
  const writesBefore=writes;
  let stale=false;
  try{await requests.advance({expectedBlobSha:before.blobSha,expectedRevision:0,event});}catch(e){stale=e.message==="Stale monitoring state identity";}
  need(stale&&writes===writesBefore,"Stale CAS was not blocked before write");
  await assertOwned();
 });
 const final=await inspect();
 need(final.status==="no-observed-blocker"&&final.lease===null&&final.counts.requests===1&&final.snapshots.lease.revision===2&&final.snapshots.requests.revision===1&&Object.entries(final.snapshots).every(([k,s])=>["lease","requests"].includes(k)||s.revision===0),"Final drill state unconfirmed");
 return {status:"passed",branch,initialCommit:initialized.commitSha,workflowCommit:env.GITHUB_SHA,checks:["seven-journal-initialization","exclusive-lease","lost-write-acknowledgement","stale-cas-blocked","request-charge-preserved","lease-release"],githubCalls:calls,githubWrites:writes,finalSnapshotDigest:final.snapshotDigest,productionMutated:false,sourceRequests:0,emails:0};
}
