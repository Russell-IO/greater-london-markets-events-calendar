// Derive review leads from the canonical append-only evidence history.
// No persisted copy of evidence, editorial decisions or notification side effects.
import {createHash} from "node:crypto";
import {validatePublishedObservation} from "../validation/publishedEvidence.js";

const kinds=new Set(["meaningful-change","parser-uncertain","target-year-not-established","extractor-version-changed","unusable-not-modified","redirect","blocked","not-found","throttled","server-error","timeout","network-error","invalid-response","recovery"]);
const clean=new Set(["baseline-established","unchanged"]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const sorted=values=>[...new Set(values)].sort(cmp);
const hash=parts=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");

export function deriveMonitoringReviewQueue(batches){
 if(!Array.isArray(batches))throw Error("Missing canonical monitoring batches");
 const all=new Map(),chains=new Map();
 for(const batch of batches){
  if(batch?.schemaVersion!==1||batch.year!==2027||!Array.isArray(batch.observations))throw Error("Invalid canonical monitoring batch");
  for(const record of batch.observations){
   if(!record||typeof record.id!=="string"||all.has(record.id))throw Error("Invalid or duplicate observation identity");
   all.set(record.id,record);
   if(record.monitoring!==undefined||record.id.startsWith("monitoring:")||record.outcome?.startsWith("monitoring-")){
    if(validatePublishedObservation(record))throw Error("Invalid monitoring observation");
    const key=JSON.stringify([record.sourceId,record.monitoring.targetYear]);
    if(!chains.has(key))chains.set(key,[]);
    chains.get(key).push(record);
   }
  }
 }
 const leads=[];
 for(const chain of chains.values()){
  chain.sort((a,b)=>Date.parse(a.monitoring.consultedAt)-Date.parse(b.monitoring.consultedAt));
  let previous=null,active=null;
  for(const record of chain){
   const m=record.monitoring,anchor=all.get(m.anchorObservationId);
   if(!anchor||anchor.monitoring!==undefined||anchor.sourceId!==record.sourceId||validatePublishedObservation(anchor)||
     m.priorObservationId!==(previous?.id??null)||
     previous&&(Date.parse(m.consultedAt)<=Date.parse(previous.monitoring.consultedAt)||m.anchorObservationId!==previous.monitoring.anchorObservationId))
    throw Error("Invalid monitoring review chain");
   previous=record;
   if(m.review===null){
    // A clean usable result ends the deduplication episode, not the review task.
    // Deferrals and isolated failures do not establish recovery.
    if(["success","not-modified"].includes(m.retrieval)&&clean.has(m.content))active=null;
    continue;
   }
   const finding=m.review;
   if(!kinds.has(finding.kind)||finding.targetYearCoverage!==m.targetYearCoverage||
     finding.dedupKey!==hash([record.sourceId,m.targetYear,finding.kind,m.state.baseline?.version??null,m.state.baseline?.digest??null]))
    throw Error("Invalid monitoring review finding");
   if(!active||active.dedupKey!==finding.dedupKey){
    active={
     id:"monitoring-review:"+hash([finding.dedupKey,record.id]),
     dedupKey:finding.dedupKey,kind:finding.kind,sourceId:record.sourceId,targetYear:m.targetYear,
     firstObservationId:record.id,firstObservedAt:m.consultedAt,
     observationIds:[],candidateProductionIds:[],candidateClaimKeys:[]
    };
    leads.push(active);
   }
   active.lastObservationId=record.id;
   active.lastObservedAt=m.consultedAt;
   active.observationIds.push(record.id);
   active.candidateProductionIds=sorted([...active.candidateProductionIds,...m.candidateProductionIds]);
   active.candidateClaimKeys=sorted([...active.candidateClaimKeys,...m.candidateClaimKeys]);
  }
 }
 return leads.sort((a,b)=>Date.parse(a.firstObservedAt)-Date.parse(b.firstObservedAt)||cmp(a.id,b.id));
}
