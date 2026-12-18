// Bounded orchestration only. No scheduler registration, production backend,
// automatic consent, publication, or notification delivery.
import {planMonitoringRun} from "./sourceMonitoringSchedule.js";
import {monitorSourceWithRobots} from "./sourceMonitoringSequence.js";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
import {validatePublishedObservation} from "../validation/publishedEvidence.js";

const need=(ok,message)=>{if(!ok)throw Error(message);};

export async function executeMonitoringRun({runId,readContext,readLedger,withExclusiveLease,persistReservation,appendEvidence,withRunLease,recordCheckpoint,clock=Date.now,createResolver,request,wait}){
 need(typeof runId==="string"&&runId.trim()&&runId.length<=200&&
  [readContext,readLedger,withExclusiveLease,persistReservation,appendEvidence,withRunLease,recordCheckpoint,clock].every(f=>typeof f==="function"),"Missing monitoring run controls");
 // The backend must serialize WHOLE runs independently of request leases.
 // It must reject an already-started run ID, even after a worker restart.
 return withRunLease(async()=>{
  let last=-1;
  const time=()=>{
   const now=clock();
   need(Number.isSafeInteger(now)&&now>=0&&now<=8640000000000000&&now>=last,"Invalid monitoring run clock");
   last=now;return now;
  };
  const runStartedAt=time();
  const checkpoint=async event=>{
   need(await recordCheckpoint({runId,at:time(),...event})===true,"Monitoring checkpoint not confirmed");
  };
  const snapshot=async()=>{
   const context=await readContext();
   need(context&&Array.isArray(context.batches)&&Array.isArray(context.report?.rows),"Missing authoritative monitoring context");
   const ledger=await readLedger();
   const plan=planMonitoringRun({config:context.config,sourceReviews:context.sourceReviews,ledger,runId,runStartedAt,now:time()});
   // Check the evidence chain before spending a request; a broken chain
   // must not become an unrecordable retrieval.
   deriveMonitoringReviewQueue(context.batches);
   return {context,plan};
  };
  const first=await snapshot();
  await checkpoint({type:"run-started",decisions:first.plan.decisions});
  const outcomes=[];
  // Freeze the original selection. Later snapshots may remove candidates,
  // but cannot expand the run beyond those originally selected.
  for(const sourceId of first.plan.selected){
   const {context,plan}=await snapshot();
   const decision=plan.decisions.find(d=>d.sourceId===sourceId);
   if(!plan.selected.includes(sourceId)){
    const outcome={sourceId,status:"skipped",reason:decision?.reason??"source-removed"};
    await checkpoint({type:"source-skipped",...outcome});
    outcomes.push(outcome);continue;
   }
   const source=context.config.sources.find(s=>s.sourceId===sourceId);
   const anchor=context.batches.flatMap(b=>b.observations).find(o=>o.id===source.anchorObservationId);
   need(anchor&&anchor.sourceId===sourceId&&!anchor.monitoring&&!validatePublishedObservation(anchor),"Invalid canonical source anchor");
   const review=context.sourceReviews.find(s=>s.sourceId===sourceId);
   await checkpoint({type:"source-started",sourceId});
   let result;
   try{
    result=await monitorSourceWithRobots({
     config:context.config,sourceId,terms:review.terms,robotsTerms:review.robotsTerms,
     batches:context.batches,report:context.report,runId,runStartedAt,
     readLedger,withExclusiveLease,persistReservation,appendEvidence,clock:time,createResolver,request,wait
    });
   }catch{
    // No raw exception text or external response in operational checkpoints.
    // Stop: charged reservations may exist without a confirmed observation.
    await checkpoint({type:"run-failed",sourceId,reason:"source-execution-unconfirmed"});
    throw Error("Monitoring source execution unconfirmed; reconcile durable state");
   }
   let outcome;
   if(result.status==="recorded"){
    const o=result.observation;
    need(o?.sourceId===sourceId&&!validatePublishedObservation(o),"Invalid monitoring execution outcome");
    outcome={sourceId,status:"recorded",observationId:o.id,retrieval:o.monitoring.retrieval,content:o.monitoring.content};
   }else{
    need(result.status==="skipped"&&typeof result.reason==="string","Invalid monitoring execution outcome");
    outcome={sourceId,status:"skipped",reason:result.reason};
   }
   await checkpoint({type:"source-finished",...outcome});
   outcomes.push(outcome);
  }
  // Do not claim an editorial review, delivery or complete live verification.
  await checkpoint({type:"run-finished",recorded:outcomes.filter(o=>o.status==="recorded").length,skipped:outcomes.filter(o=>o.status==="skipped").length});
  return {runId,status:"finished",outcomes};
 });
}
