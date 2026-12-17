// Pure distributed lease history. The shared CAS adapter must confirm the
// acquire event before side effects. Time alone never authorizes takeover.
import {createHash} from "node:crypto";
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
const instant=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const holder=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,199}$/.test(v);
const leaseId=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const keys=(v,expected)=>v&&Object.keys(v).sort().join(",")===expected;
const maxEvents=10000;
export function newMonitoringLeaseState(){
 return {schemaVersion:1,revision:0,events:[],checksum:hash([])};
}
export function replayMonitoringLeaseState(state){
 need(keys(state,"checksum,events,revision,schemaVersion")&&state.schemaVersion===1&&Array.isArray(state.events)&&
  state.events.length<=maxEvents&&state.revision===state.events.length&&state.checksum===hash(state.events),"Invalid monitoring lease state");
 let active=null,last=-1;
 const used=new Set();
 for(const e of state.events){
  need(e&&instant(e.at)&&e.at>=last&&holder(e.holder)&&leaseId(e.leaseId),"Invalid monitoring lease identity or chronology");
  last=e.at;
  if(e.type==="acquire"){
   need(keys(e,"at,holder,leaseId,type")&&active===null&&!used.has(e.leaseId),"Monitoring lease already held or reused");
   used.add(e.leaseId);
   active={holder:e.holder,leaseId:e.leaseId,acquiredAt:e.at};
  }else{
   need(active&&active.holder===e.holder&&active.leaseId===e.leaseId,"Monitoring lease owner mismatch");
   if(e.type==="release")need(keys(e,"at,holder,leaseId,type"),"Invalid monitoring lease release");
   else if(e.type==="reconcile")need(keys(e,"at,evidenceDigest,holder,leaseId,type")&&hex(e.evidenceDigest),"Missing lease reconciliation evidence");
   else throw Error("Unknown monitoring lease event");
   active=null;
  }
 }
 return active;
}
export function advanceMonitoringLeaseState(state,event){
 replayMonitoringLeaseState(state);
 need(state.revision<maxEvents,"Monitoring lease state capacity exceeded");
 const events=[...state.events,JSON.parse(JSON.stringify(event))];
 const next={schemaVersion:1,revision:events.length,events,checksum:hash(events)};
 replayMonitoringLeaseState(next);
 return next;
}
