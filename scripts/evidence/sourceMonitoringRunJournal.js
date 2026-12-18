// Local durable run journal. No production scheduler or automatic recovery.
import {createHash} from "node:crypto";
import {open,unlink} from "node:fs/promises";
import {dirname} from "node:path";
import {createMonitoringFileTransaction} from "./sourceMonitoringFileTransaction.js";

const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
const keys=(value,expected)=>value&&Object.keys(value).sort().join(",")===expected;
const instant=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
const runId=id=>typeof id==="string"&&id.trim()===id&&id.length>0&&id.length<=200;
const sourceId=id=>typeof id==="string"&&id.startsWith("source:https://")&&id.length<=2055;
const observationId=id=>typeof id==="string"&&/^monitoring:[a-f0-9]{64}$/.test(id);
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const reasons=new Set(["selected","manual-only","not-in-pilot","deferred","disabled","not-due","layout-review-unavailable","terms-not-approved","invalid-context","source-limit","run-deadline","invalid-request-kind","unsafe-url","source-url-mismatch","invalid-robots-url","access-not-approved","invalid-ledger","request-budget","host-spacing","insufficient-window","source-removed"]);
const retrievals=new Set(["success","not-modified","redirect","blocked","not-found","throttled","server-error","timeout","network-error","invalid-response","access-refused","budget-deferred"]);
const contents=new Set(["not-assessed","parser-uncertain","target-year-not-established","baseline-established","extractor-version-changed","unchanged","changed"]);
const maxEvents=10000;

export function newMonitoringRunJournal(){
 return {schemaVersion:1,revision:0,events:[],checksum:hash([])};
}
export function replayMonitoringRunJournal(state){
 need(keys(state,"checksum,events,revision,schemaVersion")&&state.schemaVersion===1&&Array.isArray(state.events)&&
  state.events.length<=maxEvents&&state.revision===state.events.length&&state.checksum===hash(state.events),"Invalid run journal");
 const runs=new Map();
 let current=null,last=-1;
 for(const e of state.events){
  need(e&&runId(e.runId)&&instant(e.at)&&e.at>=last,"Invalid run checkpoint identity or chronology");
  last=e.at;
  if(e.type==="run-started"){
   need((!current||["finished","reconciled"].includes(current.status))&&!runs.has(e.runId),"Run already started or prior run unresolved");
   need(keys(e,"at,decisions,runId,type")&&Array.isArray(e.decisions)&&e.decisions.length<=100&&
    e.decisions.every(d=>keys(d,"dueAt,lastReservationAt,reason,sourceId")&&sourceId(d.sourceId)&&instant(d.dueAt)&&
      (d.lastReservationAt===null||instant(d.lastReservationAt)&&d.lastReservationAt<=e.at)&&reasons.has(d.reason))&&
    new Set(e.decisions.map(d=>d.sourceId)).size===e.decisions.length,"Invalid run selection");
   const selected=e.decisions.filter(d=>d.reason==="selected").map(d=>d.sourceId);
   need(selected.length<=4&&e.decisions.filter(d=>d.reason==="selected").every(d=>d.dueAt<=e.at),"Invalid selected sources");
   current={runId:e.runId,status:"running",selected,startedAt:e.at,activeSource:null,outcomes:[],updatedAt:e.at};
   runs.set(e.runId,current);continue;
  }
  need(current&&current.runId===e.runId,"Unknown run checkpoint");
  if(e.type==="run-reconciled"){
   need(["running","failed"].includes(current.status)&&keys(e,"at,evidenceDigest,runId,type")&&hex(e.evidenceDigest),"Invalid run reconciliation");
   current.status="reconciled";current.reconciliationDigest=e.evidenceDigest;
  }else{
   need(current.status==="running","Run is not running");
   const expected=current.selected[current.outcomes.length];
   if(e.type==="source-started"){
    need(keys(e,"at,runId,sourceId,type")&&sourceId(e.sourceId)&&expected===e.sourceId&&current.activeSource===null,"Invalid source intent");
    current.activeSource=e.sourceId;
   }else if(e.type==="source-skipped"||e.type==="source-finished"){
    need(sourceId(e.sourceId)&&expected===e.sourceId&&
      (e.type==="source-skipped"?current.activeSource===null&&e.status==="skipped":current.activeSource===e.sourceId),"Invalid source completion");
    if(e.status==="recorded")need(keys(e,"at,content,observationId,retrieval,runId,sourceId,status,type")&&
      observationId(e.observationId)&&retrievals.has(e.retrieval)&&contents.has(e.content)&&
      !current.outcomes.some(o=>o.observationId===e.observationId),"Invalid recorded source outcome");
    else need(e.status==="skipped"&&keys(e,"at,reason,runId,sourceId,status,type")&&reasons.has(e.reason)&&e.reason!=="selected","Invalid skipped source outcome");
    current.outcomes.push({...e});current.activeSource=null;
   }else if(e.type==="run-failed"){
    need(keys(e,"at,reason,runId,sourceId,type")&&current.activeSource!==null&&current.activeSource===e.sourceId&&
      e.reason==="source-execution-unconfirmed","Invalid failure checkpoint");
    current.status="failed";
   }else if(e.type==="run-finished"){
    need(keys(e,"at,recorded,runId,skipped,type")&&current.activeSource===null&&current.outcomes.length===current.selected.length&&
      e.recorded===current.outcomes.filter(o=>o.status==="recorded").length&&e.skipped===current.outcomes.filter(o=>o.status==="skipped").length,"Incomplete run summary");
    current.status="finished";
   }else throw Error("Unknown run checkpoint type");
  }
  current.updatedAt=e.at;
 }
 return [...runs.values()];
}
export function appendMonitoringRunCheckpoint(state,event){
 replayMonitoringRunJournal(state);
 need(state.revision<maxEvents,"Run journal capacity exceeded");
 const events=[...state.events,JSON.parse(JSON.stringify(event))];
 const next={schemaVersion:1,revision:events.length,events,checksum:hash(events)};
 replayMonitoringRunJournal(next);return next;
}
async function syncDirectory(path){
 const h=await open(path,"r");try{await h.sync();}finally{await h.close();}
}
export async function initializeMonitoringRunJournal(path){
 const h=await open(path,"wx",0o600);
 try{await h.writeFile(JSON.stringify(newMonitoringRunJournal())+"\n");await h.sync();}finally{await h.close();}
 await syncDirectory(dirname(path));
}

// One trusted persistent filesystem; all runners must cooperate. A stale
// whole-run lock is never stolen. Reconciliation is explicit, not a retry.
export function createMonitoringRunJournal(path){
 const transact=createMonitoringFileTransaction(path),lockPath=path+".run.lock";
 let active=false,writing=false;
 async function read(){
  let snapshot;
  await transact(state=>{replayMonitoringRunJournal(state);snapshot=state;return null;});
  return snapshot;
 }
 async function locked(work){
  need(!active,"Run lease unavailable");
  const lock=await open(lockPath,"wx",0o600);
  try{await syncDirectory(dirname(path));return await work();}
  finally{try{await lock.close();}finally{await unlink(lockPath);await syncDirectory(dirname(path));}}
 }
 async function withRunLease(work){
  return locked(async()=>{
   const current=replayMonitoringRunJournal(await read()).at(-1);
   need(!current||["finished","reconciled"].includes(current.status),"Unresolved monitoring run; reconcile before proceeding");
   active=true;
   try{
    const result=await work();
    const after=replayMonitoringRunJournal(await read()).at(-1);
    need(after?.status==="finished"&&after.runId===result?.runId&&after.runId!==current?.runId,"Terminal checkpoint not confirmed");
    return result;
   }finally{active=false;}
  });
 }
 async function recordCheckpoint(event){
  if(!active||writing||event?.type==="run-reconciled")return false;
  writing=true;
  try{return await transact(state=>appendMonitoringRunCheckpoint(state,event));}
  finally{writing=false;}
 }
 async function reconcile({runId,at,evidenceDigest}){
  return locked(()=>transact(state=>appendMonitoringRunCheckpoint(state,{runId,at,evidenceDigest,type:"run-reconciled"})));
 }
 return {read,withRunLease,recordCheckpoint,reconcile};
}
