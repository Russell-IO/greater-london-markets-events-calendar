// Durable publication lifecycle; external GitHub facts must be independently
// verified by the caller. Never treat submission as canonical publication.
import {createHash} from "node:crypto";
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const keys=(v,k)=>v&&Object.keys(v).sort().join(",")===k;
export function newMonitoringPublicationJournal(){
 return {schemaVersion:1,revision:0,events:[],checksum:hash([])};
}
export function replayMonitoringPublicationJournal(state){
 need(keys(state,"checksum,events,revision,schemaVersion")&&state.schemaVersion===1&&Array.isArray(state.events)&&state.events.length<=10000&&state.revision===state.events.length&&state.checksum===hash(state.events),"Invalid publication journal");
 const entries=new Map(),observations=new Set();let last=-1,active=null;
 for(const e of state.events){
  need(e&&hex(e.proposalDigest)&&Number.isSafeInteger(e.at)&&e.at>=0&&e.at>=last,"Invalid publication chronology or identity");
  last=e.at;
  const prior=entries.get(e.proposalDigest);
  if(e.type==="prepared"){
   need(keys(e,"at,baseCommit,headCommit,observationIds,proposalDigest,type")&&!prior&&!active&&sha(e.baseCommit)&&sha(e.headCommit)&&e.baseCommit!==e.headCommit&&Array.isArray(e.observationIds)&&e.observationIds.length>0&&e.observationIds.every(id=>typeof id==="string"&&/^monitoring:[a-f0-9]{64}$/.test(id)&&!observations.has(id))&&new Set(e.observationIds).size===e.observationIds.length,"Invalid or conflicting prepared publication");
   for(const id of e.observationIds)observations.add(id);
   entries.set(e.proposalDigest,{...e,status:"prepared"});active=e.proposalDigest;
  }else{
   need(prior&&active===e.proposalDigest,"Publication is not pending");
   if(e.type==="submitted"){
    need((keys(e,"at,prNumber,proposalDigest,type")||keys(e,"at,evidenceDigest,prNumber,proposalDigest,type")&&hex(e.evidenceDigest))&&prior.status==="prepared"&&Number.isSafeInteger(e.prNumber)&&e.prNumber>0,"Invalid publication submission");
    entries.set(e.proposalDigest,{...prior,prNumber:e.prNumber,status:"submitted",...(e.evidenceDigest?{submissionRecoveryDigest:e.evidenceDigest}:{})});
   }else if(e.type==="published"){
    need(keys(e,"at,mergeCommit,proposalDigest,type")&&prior.status==="submitted"&&sha(e.mergeCommit),"Invalid publication confirmation");
    entries.set(e.proposalDigest,{...prior,mergeCommit:e.mergeCommit,status:"published"});active=null;
   }else if(e.type==="held"){
    need(keys(e,"at,evidenceDigest,proposalDigest,type")&&["prepared","submitted"].includes(prior.status)&&hex(e.evidenceDigest),"Invalid publication hold");
    entries.set(e.proposalDigest,{...prior,evidenceDigest:e.evidenceDigest,status:"held"});
   }else if(e.type==="reconciled"){
    need(keys(e,"at,evidenceDigest,proposalDigest,type")&&prior.status==="held"&&hex(e.evidenceDigest),"Invalid publication reconciliation");
    entries.set(e.proposalDigest,{...prior,reconciliationDigest:e.evidenceDigest,status:"reconciled"});active=null;
    // Reviewed abandonment permits a new proposal for the same observations.
    for(const id of prior.observationIds)observations.delete(id);
   }else throw Error("Unknown publication transition");
  }
 }
 return [...entries.values()];
}
export function advanceMonitoringPublicationJournal(state,event){
 replayMonitoringPublicationJournal(state);
 const events=[...state.events,JSON.parse(JSON.stringify(event))];
 const next={schemaVersion:1,revision:events.length,events,checksum:hash(events)};
 replayMonitoringPublicationJournal(next);return next;
}
