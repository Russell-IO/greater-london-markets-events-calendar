// Bounded operational buffer, not a second canonical evidence database.
// Clear only after independently confirmed publication under the shared lease.
import {createHash} from "node:crypto";
import {validatePublishedObservation} from "../validation/publishedEvidence.js";
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const keys=(v,k)=>v&&Object.keys(v).sort().join(",")===k;
const pathPattern=/^docs\/research\/evidence\/2027\/published-verification\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.json$/;
function make(revision,baseCommit,records){
 const payload={schemaVersion:1,revision,baseCommit,records};
 return {...payload,checksum:hash(payload)};
}
export function newMonitoringPendingState(){return make(0,null,[]);}
export function validateMonitoringPendingState(state){
 need(keys(state,"baseCommit,checksum,records,revision,schemaVersion")&&state.schemaVersion===1&&Number.isSafeInteger(state.revision)&&state.revision>=0&&Array.isArray(state.records)&&state.records.length<=12,"Invalid pending evidence state");
 const {checksum,...payload}=state;
 need(checksum===hash(payload)&&(state.records.length?sha(state.baseCommit):state.baseCommit===null),"Invalid pending evidence integrity");
 const ids=new Set();
 for(const record of state.records){
  need(keys(record,"observation,path")&&typeof record.path==="string"&&pathPattern.test(record.path)&&record.observation?.monitoring&&!validatePublishedObservation(record.observation)&&!ids.has(record.observation.id),"Invalid pending observation");
  ids.add(record.observation.id);
 }
 return state.records;
}
export function advanceMonitoringPendingState(state,event){
 validateMonitoringPendingState(state);
 if(event?.type==="append"){
  need(keys(event,"baseCommit,record,type")&&sha(event.baseCommit)&&(!state.records.length||state.baseCommit===event.baseCommit),"Pending evidence base mismatch");
  const next=make(state.revision+1,event.baseCommit,[...state.records,JSON.parse(JSON.stringify(event.record))]);
  validateMonitoringPendingState(next);return next;
 }
 if(event?.type==="rebase"){
  need(keys(event,"evidenceDigest,fromBaseCommit,observationIds,toBaseCommit,type")&&state.records.length>0&&event.fromBaseCommit===state.baseCommit&&sha(event.toBaseCommit)&&event.toBaseCommit!==state.baseCommit&&typeof event.evidenceDigest==="string"&&/^[a-f0-9]{64}$/.test(event.evidenceDigest)&&JSON.stringify(event.observationIds)===JSON.stringify(state.records.map(r=>r.observation.id)),"Invalid pending evidence rebase");
  return make(state.revision+1,event.toBaseCommit,state.records);
 }
 need(event?.type==="clear-published"&&keys(event,"mergeCommit,observationIds,type")&&sha(event.mergeCommit)&&state.records.length>0&&Array.isArray(event.observationIds)&&JSON.stringify(event.observationIds)===JSON.stringify(state.records.map(r=>r.observation.id)),"Pending evidence publication mismatch");
 return make(state.revision+1,null,[]);
}
