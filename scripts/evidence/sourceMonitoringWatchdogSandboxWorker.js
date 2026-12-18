// Synthetic isolated Worker: exercises the actual independent watchdog
// composition and bounded GitHub readers without accessing GitHub at all.
// Only separately provisioned sandbox health/heartbeat URLs can receive I/O.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {initialSharedMonitoringFiles,MONITORING_STATE_BRANCH} from "./sourceMonitoringSharedStore.js";
import {monitoringRequestState} from "./sourceMonitoringLedger.js";
import {createIndependentMonitoringWatchdog} from "./sourceMonitoringIndependentWatchdog.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/";
const now=Date.parse("2026-12-26T08:00:00Z"),armedAt="2026-12-26T00:00:00.000Z";
const token="synthetic-no-credential";
const scenarios=new Set(["healthy","loaded","missed","cancelled","invalid-journal","stalled","signal-unavailable"]);
const sha=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const mutationId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
export function createSyntheticMonitoringWatchdog({env={},fetchImpl=globalThis.fetch}={}){
 const enabled=env.SOURCE_MONITORING_SANDBOX_ENABLED;
 need(enabled===undefined||enabled==="false"||enabled==="true","Invalid sandbox activation");
 if(enabled!=="true")return async()=>({status:"disabled",reason:"not-armed"});
 const scenario=env.SOURCE_MONITORING_SANDBOX_SCENARIO;
 need(scenarios.has(scenario),"Unknown synthetic monitoring scenario");
 const health=env.SOURCE_MONITORING_SANDBOX_HEALTH_URL,heartbeat=env.SOURCE_MONITORING_SANDBOX_HEARTBEAT_URL;
 const routes=new Map();
 for(const f of initialSharedMonitoringFiles()){
  const state=JSON.parse(f.content);
  if(scenario==="loaded"&&state.kind==="requests"){
   const rows=Array.from({length:1000},(_,i)=>({runId:"synthetic:"+i,reservationId:"synthetic:"+i+":0",at:now-(1000-i)*3600000,hostname:"example.invalid",kind:"source",sourceId:"source:https://example.invalid/sandbox"}));
   state.journal={revision:rows.length,state:monitoringRequestState(rows)};state.mutationId=mutationId;
  }
  if(scenario==="loaded"&&state.kind==="runs"){
   const events=Array.from({length:730},(_,i)=>{
    const runId="synthetic:"+i,at=now-(730-i)*3600000;
    return [{type:"run-started",runId,at,decisions:[]},{type:"run-finished",runId,at:at+1,recorded:0,skipped:0}];
   }).flat();
   state.journal={schemaVersion:1,revision:events.length,events,checksum:hash(events)};state.mutationId=mutationId;
  }
  if(scenario==="stalled"&&state.kind==="lease"){
   const events=[{type:"acquire",holder:"synthetic:stalled",leaseId:mutationId,at:now-3600000}];
   state.journal={schemaVersion:1,revision:1,events,checksum:hash(events)};state.mutationId=mutationId;
  }
  const bytes=Buffer.from(JSON.stringify(state)+"\n");
  routes.set(root+"contents/"+f.path+"?ref="+encodeURIComponent(MONITORING_STATE_BRANCH),{type:"file",path:f.path,encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:scenario==="invalid-journal"&&state.kind==="lease"?"a".repeat(40):sha(bytes)});
 }
 const repository={id:1187438579,full_name:"SachinKainth/greater-london-markets-events-calendar"},head_sha="c".repeat(40);
 const run={id:123,run_attempt:1,repository,head_repository:repository,head_branch:"main",path:".github/workflows/source-monitoring.yml",event:"schedule",head_sha,created_at:"2026-12-26T06:18:00Z",status:"completed",conclusion:scenario==="cancelled"?"cancelled":"success"};
 const job={id:456,run_id:123,run_attempt:1,head_sha,name:"monitor",status:"completed",conclusion:"success",steps:[{name:"Run protected monitoring operation",number:4,status:"completed",conclusion:"success"},{name:"Monitoring result: finished",number:5,status:"completed",conclusion:"success"}]};
 const list=root+"actions/workflows/source-monitoring.yml/runs?branch=main&event=schedule&per_page=20&created="+encodeURIComponent(">="+new Date(now-36*3600000).toISOString());
 routes.set(list,scenario==="missed"?{total_count:0,workflow_runs:[]}:{total_count:1,workflow_runs:[run]});
 routes.set(root+"actions/runs/123/attempts/1/jobs?per_page=100",{total_count:1,jobs:[job]});
 const syntheticFetch=async(url,options)=>{
  if(typeof url==="string"&&url.startsWith(root)){
   need(options?.method==="GET"&&options.headers?.Authorization==="Bearer "+token&&routes.has(url),"Unexpected synthetic GitHub request");
   return reply(routes.get(url));
  }
  need([health,health+"/fail",heartbeat].includes(url)&&options?.method==="POST"&&options.headers?.Authorization===undefined,"Unexpected sandbox external request");
  if(scenario==="signal-unavailable")return reply({},503);
  return fetchImpl(url,options);
 };
 return createIndependentMonitoringWatchdog({env:{
  SOURCE_MONITORING_WATCHDOG_ENABLED:"true",SOURCE_MONITORING_WATCHDOG_EXPECTED:"calendar-source-monitoring-pilot",SOURCE_MONITORING_WATCHDOG_ARMED_AT:armedAt,
  SOURCE_MONITORING_WATCHDOG_READ_TOKEN:token,SOURCE_MONITORING_WATCHDOG_HEALTH_URL:health,SOURCE_MONITORING_WATCHDOG_HEARTBEAT_URL:heartbeat
 },clock:()=>now,fetchImpl:syntheticFetch});
}
export default {
 async scheduled(controller,env){
  need(controller?.cron==="*/15 * * * *","Unexpected synthetic monitoring schedule");
  try{
   const result=await createSyntheticMonitoringWatchdog({env})();
   console.log("Synthetic source-monitoring watchdog:",result.status,result.reason);
   return result;
  }catch{throw Error("Synthetic source-monitoring watchdog tick failed");}
 }
};
