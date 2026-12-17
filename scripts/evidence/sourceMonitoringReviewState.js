// Operational state only. Canonical observations and editorial decisions stay
// in the evidence store. No transport or automatic retry in this module.
import {createHash} from "node:crypto";
import {open} from "node:fs/promises";
import {dirname} from "node:path";
import {createMonitoringFileTransaction} from "./sourceMonitoringFileTransaction.js";

const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const reviewId=value=>typeof value==="string"&&/^monitoring-review:[a-f0-9]{64}$/.test(value);
const timestamp=value=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const need=(condition,message)=>{if(!condition)throw Error(message);};
const maxEvents=10000;
const keys=(value,expected)=>value&&Object.keys(value).sort().join(",")===expected;

function apply(entries,event){
 need(keys(event,"at,reviewId,type,value")&&reviewId(event.reviewId)&&timestamp(event.at),"Invalid review state event");
 const previous=entries.get(event.reviewId);
 if(event.type==="reserve"){
  need(!previous&&hex(event.value),"Invalid or duplicate notification reservation");
  entries.set(event.reviewId,{reviewId:event.reviewId,key:"source-monitoring:"+event.reviewId.slice(18),payloadDigest:event.value,delivery:"reserved",attempts:0,review:"pending",updatedAt:event.at});
  return;
 }
 need(previous,"Unknown review reservation");
 const next={...previous,updatedAt:event.at};
 if(event.type==="attempt"){
  // A sending/uncertain reservation cannot be retried blindly. A later
  // transport adapter must reconcile provider acceptance first.
  need(["reserved","rejected"].includes(previous.delivery)&&event.value===null,"Notification is not eligible for an attempt");
  next.delivery="sending";next.attempts++;
 }else if(event.type==="accepted"||event.type==="rejected"||event.type==="uncertain"){
  need(previous.delivery==="sending"&&event.value===null,"No outstanding notification attempt");
  next.delivery=event.type;
 }else if(event.type==="reconcile-accepted"||event.type==="reconcile-rejected"){
  need(["sending","uncertain"].includes(previous.delivery)&&hex(event.value),"Missing provider reconciliation evidence");
  next.delivery=event.type==="reconcile-accepted"?"accepted":"rejected";
 }else if(event.type==="acknowledge"){
  need(previous.review==="pending"&&hex(event.value),"Invalid review acknowledgement");
  next.review="acknowledged";
 }else throw Error("Unknown review state transition");
 entries.set(event.reviewId,next);
}

export function newMonitoringReviewState(){
 return {schemaVersion:1,revision:0,events:[],checksum:hash([])};
}
export function replayMonitoringReviewState(state){
 need(keys(state,"checksum,events,revision,schemaVersion")&&state.schemaVersion===1&&Array.isArray(state.events)&&
  state.events.length<=maxEvents&&state.revision===state.events.length&&state.checksum===hash(state.events),"Invalid review state");
 const entries=new Map();
 let last=null;
 for(const event of state.events){
  need(timestamp(event?.at)&&(!last||event.at>=last),"Invalid review state chronology");
  apply(entries,event);last=event.at;
 }
 return [...entries.values()];
}
export function advanceMonitoringReviewState(state,event){
 replayMonitoringReviewState(state);
 need(state.revision<maxEvents,"Review state capacity exceeded");
 const events=[...state.events,JSON.parse(JSON.stringify(event))];
 const next={schemaVersion:1,revision:events.length,events,checksum:hash(events)};
 replayMonitoringReviewState(next);
 return next;
}

// Explicit create-only initialization; never reset state on restart.
export async function initializeMonitoringReviewState(path){
 const handle=await open(path,"wx",0o600);
 try{await handle.writeFile(JSON.stringify(newMonitoringReviewState())+"\n");await handle.sync();}
 finally{await handle.close();}
 const directory=await open(dirname(path),"r");
 try{await directory.sync();}finally{await directory.close();}
}

// Trusted single-host filesystem only. The deployed adapter must supply
// equivalent shared compare-and-swap semantics, not ephemeral runner state.
export function createMonitoringReviewStore(path){
 const transact=createMonitoringFileTransaction(path);
 return {
  async read(){
   let snapshot;
   await transact(current=>{
    replayMonitoringReviewState(current);snapshot=current;return null;
   });
   return snapshot;
  },
  async advance({expectedRevision,event}){
   return transact(current=>{
    replayMonitoringReviewState(current);
    if(current.revision!==expectedRevision)return null;
    return advanceMonitoringReviewState(current,event);
   });
  }
 };
}
