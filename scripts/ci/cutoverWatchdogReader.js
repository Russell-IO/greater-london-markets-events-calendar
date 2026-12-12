// Read-only GitHub workflow evidence for an independently hosted watchdog.
// Authentication is scoped to a fixed repository/workflow; no workflow dispatch.
const repo="SachinKainth/greater-london-markets-events-calendar",repoId=1187438579,api="https://api.github.com/repos/"+repo;
const workflow="cutover-execution.yml";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createWatchdogRunReader({token,fetchImpl=globalThis.fetch,clock=Date.now}){
 need(typeof token==="string"&&token.length>0,"Missing watchdog read credential");
 return async function runs(){
  // Only recent execution runs are needed to assess the latest failure.
  // Limit the query to a bounded two-hour window to avoid pagination
  // after the 15-minute catch-up schedule accumulates over 100 runs.
  const now=clock();
  need(Number.isFinite(now),"Invalid watchdog query time");
  const since=new Date(now-2*60*60*1000).toISOString();
  let res;
  try{res=await fetchImpl(api+"/actions/workflows/"+workflow+"/runs?branch=main&per_page=100&created="+encodeURIComponent(">="+since),{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"}});}
  catch{throw Error("Watchdog workflow query failed");}
  need(res.ok,"Watchdog workflow HTTP "+res.status);
  need(!res.headers?.get("link")?.includes('rel="next"'),"Incomplete watchdog workflow listing");
  const data=await res.json();
  need(Array.isArray(data.workflow_runs)&&data.total_count===data.workflow_runs.length,"Incomplete watchdog workflow evidence");
  return data.workflow_runs.filter(r=>r.repository?.id===repoId&&r.head_repository?.id===repoId&&r.head_branch==="main"&&r.path===".github/workflows/"+workflow&&["schedule","workflow_dispatch"].includes(r.event)).map(r=>{
   need(Number.isSafeInteger(r.id)&&r.id>0&&Number.isFinite(Date.parse(r.created_at))&&typeof r.status==="string","Invalid watchdog workflow identity");
   return {id:r.id,created_at:r.created_at,status:r.status,conclusion:r.conclusion??null};
  });
 };
}
