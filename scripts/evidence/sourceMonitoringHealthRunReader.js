// Bounded read-only scheduled workflow evidence. No raw log downloads,
// workflow dispatch, mutation or provider access. Web APIs only.
const repo="SachinKainth/greater-london-markets-events-calendar",repoId=1187438579,root="https://api.github.com/repos/"+repo;
const path=".github/workflows/source-monitoring.yml";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const positive=v=>Number.isSafeInteger(v)&&v>0;
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const states=new Set(["queued","in_progress","waiting","pending","requested","completed"]);
const terminal=new Set(["success","failure","cancelled","timed_out","action_required","neutral","skipped","stale","startup_failure"]);
const outcomes=new Set(["finished","published","submitted","pending","held","disabled"]);
const validState=r=>states.has(r.status)&&(r.status==="completed"?terminal.has(r.conclusion):r.conclusion===null);
export function createMonitoringHealthRunReader({token,clock=Date.now,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof clock==="function"&&typeof fetchImpl==="function","Invalid health workflow reader configuration");
 async function get(endpoint){
  const response=await fetchImpl(root+endpoint,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"calendar-source-monitoring-health"}});
  try{
   need(response.status===200&&!response.headers?.get("link")?.includes('rel="next"'),"Incomplete monitoring workflow evidence");
   const stream=response.body?.getReader();need(stream,"Missing workflow evidence response");
   let size=0;const chunks=[];
   try{
    for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Workflow evidence exceeds limit");chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
  }finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 }
 return async function readRuns(){
  const now=clock();need(Number.isSafeInteger(now)&&now>=36*3600000,"Invalid workflow evidence clock");
  const since=new Date(now-36*3600000).toISOString();
  const endpoint="/actions/workflows/source-monitoring.yml/runs?branch=main&event=schedule&per_page=20&created="+encodeURIComponent(">="+since);
  function normalize(data){
   need(Array.isArray(data.workflow_runs)&&data.total_count===data.workflow_runs.length&&data.total_count<=8,"Incomplete or excessive monitoring workflow history");
   const runs=data.workflow_runs.map(r=>{
    const createdAt=Date.parse(r.created_at);
    need(positive(r.id)&&positive(r.run_attempt)&&r.repository?.id===repoId&&r.repository.full_name===repo&&r.head_repository?.id===repoId&&r.head_repository.full_name===repo&&r.head_branch==="main"&&(r.path===path||r.path===path+"@refs/heads/main")&&r.event==="schedule"&&sha(r.head_sha)&&Number.isSafeInteger(createdAt)&&createdAt>=now-36*3600000&&createdAt<=now&&validState(r),"Invalid monitoring workflow identity");
    return {runId:r.id,attempt:r.run_attempt,event:r.event,createdAt,status:r.status,conclusion:r.conclusion,headSha:r.head_sha};
   }).sort((a,b)=>a.runId-b.runId);
   need(new Set(runs.map(r=>r.runId)).size===runs.length,"Duplicate monitoring workflow identity");return runs;
  }
  const first=normalize(await get(endpoint)),results=[];
  for(const run of first){
   let monitorJob=null;
   // Nonterminal and failed runs are already classifiable by run status.
   if(run.status==="completed"&&run.conclusion==="success"){
    const jobs=await get("/actions/runs/"+run.runId+"/attempts/"+run.attempt+"/jobs?per_page=100");
    need(Array.isArray(jobs.jobs)&&jobs.total_count===jobs.jobs.length&&jobs.total_count<=10&&jobs.jobs.every(j=>positive(j.id)&&j.run_id===run.runId&&j.run_attempt===run.attempt&&j.head_sha===run.headSha&&validState(j))&&new Set(jobs.jobs.map(j=>j.id)).size===jobs.jobs.length,"Incomplete monitoring job evidence");
    const matches=jobs.jobs.filter(j=>j.name==="monitor");
    need(matches.length<=1,"Ambiguous monitoring job");
    if(matches.length){
     const job=matches[0];let result=null;
     if(job.status==="completed"&&job.conclusion==="success"){
      need(Array.isArray(job.steps)&&job.steps.length<=30&&job.steps.every(s=>typeof s.name==="string"&&positive(s.number)&&validState(s))&&new Set(job.steps.map(s=>s.number)).size===job.steps.length,"Invalid monitoring step evidence");
      const execution=job.steps.filter(s=>s.name==="Run protected monitoring operation"),markers=job.steps.filter(s=>s.name.startsWith("Monitoring result: ")&&s.conclusion==="success");
      if(execution.length===1&&execution[0].status==="completed"&&execution[0].conclusion==="success"&&markers.length===1&&markers[0].status==="completed"&&markers[0].number>execution[0].number){
       const value=markers[0].name.slice("Monitoring result: ".length);if(outcomes.has(value))result=value;
      }
     }
     monitorJob={status:job.status,conclusion:job.conclusion,result};
    }
   }
   results.push({...run,monitorJob});
  }
  need(JSON.stringify(normalize(await get(endpoint)))===JSON.stringify(first),"Monitoring workflow history changed during read");
  return results;
 };
}
