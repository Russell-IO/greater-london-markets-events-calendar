// Provider-neutral notification orchestration. No credentials, provider
// selection, network implementation, or production activation.
import {createHash} from "node:crypto";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
import {replayMonitoringReviewState} from "./sourceMonitoringReviewState.js";

const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const need=(ok,message)=>{if(!ok)throw Error(message);};
const maxAttempts=3,maxPerRun=4,retryMs=3600000;

// Only immutable FIRST-observation data enters the reserved payload.
// Subsequent observations update the queue, never an already reserved email.
function notification(lead,first){
 const url=new URL(first.url);
 need(url.protocol==="https:"&&!url.username&&!url.password&&!url.hash&&url.href.length<=2048,"Invalid notification source");
 const m=first.monitoring;
 const identities=m.candidateProductionIds;
 const listed=[...new Set(identities)].sort().slice(0,20).map(id=>JSON.stringify(id.slice(0,120)));
 const text=[
  "Automated source review lead; not an editorial decision.",
  "Source: "+url.href,
  "Finding: "+lead.kind,
  "Target year: "+lead.targetYear,
  "First observation: "+lead.firstObservationId,
  "Observed at (UTC): "+lead.firstObservedAt,
  "Candidate event IDs (up to 20): "+(listed.join(", ")||"none linked"),
  "Review ID: "+lead.id,
  "Inspect the canonical evidence and review queue before changing published data."
 ].join("\n");
 return {key:"source-monitoring:"+lead.id.slice(18),subject:"Calendar source review: "+lead.kind,text};
}

// Both normal delivery and recovery verify the same immutable payloads.
export function validateMonitoringNotificationReservations(batches,state){
 const queue=deriveMonitoringReviewQueue(batches);
 const observations=new Map(batches.flatMap(b=>b.observations).map(o=>[o.id,o]));
 const payloads=new Map(queue.map(lead=>[lead.id,notification(lead,observations.get(lead.firstObservationId))]));
 const entries=replayMonitoringReviewState(state);
 for(const entry of entries){
  need(payloads.has(entry.reviewId)&&entry.payloadDigest===hash(payloads.get(entry.reviewId)),"Reserved notification evidence mismatch");
 }
 return {queue,payloads,entries};
}

export async function deliverMonitoringReviews({enabled=false,batches,store,send,clock=Date.now}){
 if(enabled!==true)return {status:"disabled",outcomes:[]};
 need(typeof store?.read==="function"&&typeof store.advance==="function"&&typeof send==="function"&&typeof clock==="function","Missing notification controls");
 let state=await store.read();
 const validated=validateMonitoringNotificationReservations(batches,state);
 const {queue,payloads}=validated;
 let entries=validated.entries;
 let last=state.events.length?Date.parse(state.events.at(-1).at):-1;
 const time=()=>{
  const now=clock();
  need(Number.isSafeInteger(now)&&now>=0&&now<=8640000000000000&&now>=last,"Invalid notification clock");
  last=now;return now;
 };
 async function advance(reviewId,type,value=null){
  const event={reviewId,type,value,at:new Date(time()).toISOString()};
  need(await store.advance({expectedRevision:state.revision,event})===true,"Notification checkpoint not confirmed");
  const next=await store.read();
  entries=replayMonitoringReviewState(next);
  need(next.revision===state.revision+1&&hash(next.events.slice(0,-1))===hash(state.events)&&hash(next.events.at(-1))===hash(event),"Notification checkpoint readback mismatch");
  state=next;
 }
 const outcomes=[];
 let attempted=0;
 for(const lead of queue){
  const payload=payloads.get(lead.id);
  let entry=entries.find(e=>e.reviewId===lead.id);
  const note=status=>outcomes.push({reviewId:lead.id,status});
  if(entry?.delivery==="accepted"){note("already-accepted");continue;}
  if(["sending","uncertain"].includes(entry?.delivery)){note("reconciliation-required");continue;}
  if(entry?.review==="acknowledged"){note("already-acknowledged");continue;}
  if(entry?.attempts>=maxAttempts){note("retry-limit");continue;}
  if(entry?.delivery==="rejected"&&time()-Date.parse(entry.updatedAt)<retryMs){note("retry-deferred");continue;}
  if(attempted>=maxPerRun){note("run-limit");continue;}
  if(!entry){
   await advance(lead.id,"reserve",hash(payload));
   entry=entries.find(e=>e.reviewId===lead.id);
  }
  need(entry?.payloadDigest===hash(payload)&&entry.key===payload.key,"Reserved payload mismatch");
  await advance(lead.id,"attempt");
  attempted++;
  let result="uncertain";
  try{
   // Adapter must report definite rejection only when nonacceptance is
   // proven. Timeout, exceptions and malformed receipts are ambiguous.
   const receipt=await send({...payload,payloadDigest:entry.payloadDigest});
   if(receipt?.key===payload.key&&receipt.payloadDigest===entry.payloadDigest&&
      ["accepted","rejected"].includes(receipt.status))result=receipt.status;
  }catch{/* Do not persist raw provider errors or secrets. */}
  await advance(lead.id,result);
  note(result);
 }
 return {status:"finished",attempted,outcomes};
}
