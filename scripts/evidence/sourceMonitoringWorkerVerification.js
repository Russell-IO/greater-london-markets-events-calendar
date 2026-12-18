// Verify that the exact hosted lease owner is a completed GitHub Actions
// attempt. Never interpret age, cancellation request or a newer attempt as
// proof of quiescence. This does not establish global operator exclusivity.
import {Buffer} from "node:buffer";
const repo="SachinKainth/greater-london-markets-events-calendar";
const root="https://api.github.com/repos/"+repo;
const need=(ok,message)=>{if(!ok)throw Error(message);};
const positive=v=>typeof v==="string"&&/^[1-9][0-9]{0,15}$/.test(v)&&Number.isSafeInteger(Number(v));
const terminal=new Set(["success","failure","cancelled","timed_out","action_required","neutral","skipped","stale","startup_failure"]);
const time=v=>typeof v==="string"?Date.parse(v):NaN;
export function createMonitoringWorkerVerifier({token,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof fetchImpl==="function","Invalid monitoring worker verifier configuration");
 async function get(path){
  const response=await fetchImpl(root+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  try{
   need(response.status===200,"Monitoring worker verification read failed");
   const stream=response.body?.getReader();need(stream,"Missing monitoring worker response");
   let size=0;const chunks=[];
   try{for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Monitoring worker response exceeds limit");chunks.push(Buffer.from(value));}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}
   finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
  }finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 }
 return async function verify(lease){
  const match=/^github:([1-9][0-9]*):([1-9][0-9]*)$/.exec(lease?.holder??"");
  need(match&&positive(match[1])&&positive(match[2])&&Number.isSafeInteger(lease.acquiredAt),"Unrecognized hosted monitoring lease owner");
  const [,id,attempt]=match,runPath="/actions/runs/"+id;
  function assertRun(run){
   need(run.id===Number(id)&&run.run_attempt===Number(attempt)&&run.repository?.full_name===repo&&run.head_repository?.full_name===repo&&run.head_branch==="main"&&run.path===".github/workflows/source-monitoring.yml"&&["schedule","workflow_dispatch"].includes(run.event)&&run.status==="completed"&&terminal.has(run.conclusion)&&/^[a-f0-9]{40}$/.test(run.head_sha??"")&&time(run.updated_at)>=lease.acquiredAt,"Monitoring worker termination unconfirmed");
  }
  const exact=await get(runPath+"/attempts/"+attempt);assertRun(exact);
  const jobs=await get(runPath+"/attempts/"+attempt+"/jobs?per_page=100");
  need(Array.isArray(jobs.jobs)&&jobs.total_count===jobs.jobs.length&&jobs.total_count<=100&&jobs.jobs.every(j=>j.run_id===Number(id)&&j.run_attempt===Number(attempt)&&j.status==="completed"&&terminal.has(j.conclusion)),"Monitoring worker jobs not confirmed terminal");
  const matches=jobs.jobs.filter(j=>j.name==="monitor");
  need(matches.length===1&&matches[0].runner_id>0&&time(matches[0].started_at)<=lease.acquiredAt&&time(matches[0].completed_at)>=lease.acquiredAt,"Monitoring lease worker job unconfirmed");
  const latest=await get(runPath);assertRun(latest);
  need(latest.head_sha===exact.head_sha&&latest.conclusion===exact.conclusion,"Monitoring worker attempt changed");
  return {holder:lease.holder,leaseId:lease.leaseId,runId:Number(id),attempt:Number(attempt),headSha:exact.head_sha,conclusion:exact.conclusion,jobId:matches[0].id,completedAt:matches[0].completed_at};
 };
}
