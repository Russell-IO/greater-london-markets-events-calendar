// Dispatch only reviewed verification workflows from main; no repository writes.
import {setTimeout as sleep} from "node:timers/promises";
import {hostedStaticPreviewTarget} from "../metadata/hostedStaticPreviewTarget.js";
const repo="SachinKainth/greater-london-markets-events-calendar",repoId=1187438579;
const api="https://api.github.com/repos/"+repo;
const paths={production:"verify-hosted-staged-calendar.yml",privacy:"cloudflare-build-config-audit.yml",preview:"hosted-static-postcode-preview.yml"};
const isSha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const isId=v=>Number.isSafeInteger(v)&&v>0;
const correlation=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const need=(condition,message)=>{if(!condition)throw new Error(message);};
export class VerificationRunFailed extends Error {
 constructor(){super("Verification workflow did not succeed");this.name="VerificationRunFailed";}
}
export function createVerificationDispatcher({token,fetchImpl=globalThis.fetch,clock=Date.now,delay=sleep}){
 need(typeof token==="string"&&token.length>0,"Missing verification dispatch credential");
 async function request(path,body,allowMissing=false){
  const method=body?"POST":"GET";
  let res;
  try{res=await fetchImpl(api+path,{method,redirect:"error",signal:AbortSignal.timeout(20000),headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":method==="POST"?"2026-03-10":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw new Error("Verification "+method+" request failed; do not blindly retry dispatch");}
  if(allowMissing&&method==="GET"&&res.status===404)return null;
  need(res.status===200,"Verification "+method+" HTTP "+res.status);
  need(!res.headers?.get("link")?.includes('rel="next"'),"Incomplete verification run listing");
  try{return await res.json();}catch{throw new Error("Invalid verification response");}
 }
 async function assertMain(expectedSha){
  need(isSha(expectedSha),"Invalid expected main SHA");
  const main=await request("/branches/main");
  need(main.commit?.sha===expectedSha,"Main changed; verification must stop");
 }
 async function dispatch({kind,workflowSha,preview,requestId}){
  need(Object.hasOwn(paths,kind)&&isSha(workflowSha),"Invalid verification request");
  const inputs=kind==="preview"?(()=>{const t=hostedStaticPreviewTarget(preview?.url,preview?.sha,preview?.mode);return {preview_url:t.url,expected_sha:t.sha,mode:t.mode};})():{strict_production:true};
  need(requestId===undefined||correlation(requestId),"Invalid verification correlation ID");
  if(requestId!==undefined)inputs.cutover_request_id=requestId;
  await assertMain(workflowSha);
  // API 2026-03-10 returns the exact run ID; never guess via a recent-run search.
  // GitHub REST timestamps have whole-second resolution. Round down only
  // the lower boundary; exact returned run ID and SHA remain mandatory.
  const notBefore=new Date(Math.floor(clock()/1000)*1000).toISOString();
  const result=await request("/actions/workflows/"+paths[kind]+"/dispatches",{ref:"main",inputs});
  need(isId(result.workflow_run_id)&&result.run_url===api+"/actions/runs/"+result.workflow_run_id,"Dispatch run identity missing");
  return {kind,runId:result.workflow_run_id,workflowSha,notBefore,...(requestId?{requestId}:{})};
 }
 async function recover({kind,workflowSha,notBefore,requestId,actorId}){
  need(Object.hasOwn(paths,kind)&&isSha(workflowSha)&&correlation(requestId)&&isId(actorId)&&Number.isFinite(Date.parse(notBefore)),"Invalid verification recovery intent");
  await assertMain(workflowSha);
  const list=await request("/actions/workflows/"+paths[kind]+"/runs?event=workflow_dispatch&branch=main&head_sha="+workflowSha+"&per_page=100");
  need(Array.isArray(list.workflow_runs)&&list.total_count===list.workflow_runs.length,"Incomplete verification recovery listing");
  const matches=list.workflow_runs.filter(r=>r.display_title==="cutover-verification:"+requestId);
  need(matches.length<=1,"Ambiguous verification correlation");
  if(!matches.length)return null; // Absence does not authorize redispatch.
  const run=matches[0];
  need(isId(run.id)&&run.actor?.id===actorId&&run.repository?.id===repoId&&run.head_repository?.id===repoId&&run.head_sha===workflowSha&&run.head_branch==="main"&&run.event==="workflow_dispatch"&&run.path===".github/workflows/"+paths[kind]&&Date.parse(run.created_at)>=Date.parse(notBefore),"Recovered verification identity mismatch");
  return {kind,runId:run.id,workflowSha,notBefore,requestId};
 }
 async function wait(ticket,{timeoutMs=20*60*1000,pollMs=15000}={}){
  need(Object.hasOwn(paths,ticket?.kind)&&isId(ticket.runId)&&isSha(ticket.workflowSha)&&Number.isFinite(Date.parse(ticket.notBefore)),"Invalid verification ticket");
  need(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=25*60*1000&&Number.isSafeInteger(pollMs)&&pollMs>0&&pollMs<=60000,"Invalid verification timeout");
  const deadline=clock()+timeoutMs;
  while(clock()<deadline){
   // An acknowledged dispatch can precede visibility of its run record.
   // Retry only the exact read, never dispatch another workflow.
   const run=await request("/actions/runs/"+ticket.runId,undefined,true);
   if(run===null){await delay(Math.min(pollMs,Math.max(0,deadline-clock())));continue;}
   // The run resource can be visible before its identity metadata is fully
   // populated. Keep polling only the acknowledged ID until completion;
   // never accept an incomplete or mismatched completed run.
   const fields=[
    ["run-id",run.id===ticket.runId],
    ["repository",run.repository?.id===repoId],
    ["head-repository",run.head_repository?.id===repoId],
    ["head-sha",run.head_sha===ticket.workflowSha],
    ["head-branch",run.head_branch==="main"],
    ["event",run.event==="workflow_dispatch"],
    ["path",run.path===".github/workflows/"+paths[ticket.kind]],
    ["created-at",Date.parse(run.created_at)>=Date.parse(ticket.notBefore)],
    ["correlation",ticket.requestId===undefined||(correlation(ticket.requestId)&&run.display_title==="cutover-verification:"+ticket.requestId)],
    ["actor",ticket.actorId===undefined||(isId(ticket.actorId)&&run.actor?.id===ticket.actorId)]
   ];
   const mismatches=fields.filter(([,ok])=>!ok).map(([name])=>name);
   if(mismatches.length){
    // Never ignore an unexpected resource ID. Other fields may be pending
    // while queued; no success or further action until all are validated.
    need(run.id===ticket.runId&&run.status!=="completed","Dispatched run identity mismatch: "+mismatches.join(","));
    await delay(Math.min(pollMs,Math.max(0,deadline-clock())));
    continue;
   }
   if(run.status==="completed"){
    if(run.conclusion!=="success")throw new VerificationRunFailed();
    await assertMain(ticket.workflowSha);
    return ticket;
   }
   await delay(Math.min(pollMs,Math.max(0,deadline-clock())));
  }
  throw new Error("Verification workflow timed out");
 }
 return {dispatch,recover,wait,assertMain};
}
