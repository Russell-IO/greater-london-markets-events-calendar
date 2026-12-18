// Pure guard for a future durable compare-and-swap transaction.
// The caller must hold a storage-level transaction or exclusive lease.
import {isDeepStrictEqual as equal} from "node:util";
import {validatePublishedObservation} from "../validation/publishedEvidence.js";

export function validateMonitoringAppend(current,amendment){
 const {expectedBatches,batches,batchIndex,observation,changed}=amendment;
 if(!equal(current,expectedBatches))return false;
 if(changed!==true||!Array.isArray(current)||!Array.isArray(batches)||
    current.length!==batches.length||!Number.isInteger(batchIndex)||
    batchIndex<0||batchIndex>=current.length||!observation?.monitoring||
    validatePublishedObservation(observation)||
    !equal(amendment.accessEvidence??null,observation.monitoring.accessEvidence??null))return false;
 const ids=new Set();
 for(const batch of current){
  if(!Array.isArray(batch.observations))return false;
  for(const record of batch.observations){
   if(ids.has(record.id)||record.id===observation.id)return false;
   ids.add(record.id);
  }
 }
 const original=current[batchIndex];
 if(!original.observations.some(record=>record.id===observation.monitoring.anchorObservationId&&record.sourceId===observation.sourceId&&!record.monitoring))return false;
 const expected=current.map((batch,index)=>index===batchIndex?
  {...batch,observations:[...batch.observations,observation]}:batch);
 return equal(expected,batches);
}
