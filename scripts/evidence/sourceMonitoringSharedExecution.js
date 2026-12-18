// Wire the shared operational journals to the existing retrieval and email
// engines. Canonical evidence publishing remains an explicit trusted adapter.
import {createSharedMonitoringLease,createSharedMonitoringStore,createSharedRequestAccounting,createSharedProviderJournal} from "./sourceMonitoringSharedStore.js";
import {executeMonitoringRun} from "./sourceMonitoringRunner.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {deliverMonitoringReviews} from "./sourceMonitoringNotifications.js";
import {createMonitoringResendTransport} from "./sourceMonitoringResend.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function executeSharedMonitoringOperation({enabled=false,storage,holder,runId,readContext,appendEvidence,notificationsEnabled=false,email,clock=Date.now,createResolver,request,wait}={}){
 if(enabled!==true)return {status:"disabled"};
 need(typeof readContext==="function"&&typeof appendEvidence==="function"&&typeof clock==="function","Missing canonical evidence controls");
 const lease=createSharedMonitoringLease({...storage,holder,clock});
 return lease.withLease(({assertOwned})=>executeMonitoringUnderLease({storage,runId,readContext,appendEvidence,notificationsEnabled,email,clock,createResolver,request,wait,assertOwned}));
}
// Internal composition boundary: caller must own the shared operation lease.
export async function executeMonitoringUnderLease({storage,runId,readContext,appendEvidence,notificationsEnabled=false,email,clock=Date.now,createResolver,request,wait,assertOwned,pendingOnly=false}){
 need(typeof assertOwned==="function","Shared operation lease required");
 await assertOwned();
  let poisoned=false,requestScope=null,runActive=false;
  // Some lower-level transport errors are classified rather than thrown.
  // Preserve any ambiguous storage/ownership failure at operation level.
  const guarded=async work=>{
   try{await assertOwned();const result=await work();await assertOwned();return result;}
   catch(error){poisoned=true;throw error;}
  };
  const runs=createSharedMonitoringStore({...storage,kind:"runs"});
  const reviews=createSharedMonitoringStore({...storage,kind:"reviews"});
  const requests=createSharedRequestAccounting(storage);
  const context=()=>guarded(readContext);
  const initial=await context();
  const readRuns=async()=>guarded(()=>runs.read());
  const prior=replayMonitoringRunJournal((await readRuns()).state.journal);
  need(!prior.some(r=>r.runId===runId)&&(!prior.length||["finished","reconciled"].includes(prior.at(-1).status)),"Prior monitoring run unresolved or reused");
  // Validate all operational stores before source activity, even if no
  // notification is due. Never initialize or silently repair missing state.
  await guarded(()=>reviews.read());
  await guarded(()=>createSharedMonitoringStore({...storage,kind:"provider"}).read());
  await guarded(()=>requests.read());
  const result=await executeMonitoringRun({
   runId,readContext:context,clock,createResolver,request,wait,
   withRunLease:async work=>{
    need(!runActive,"Run already active");runActive=true;
    try{return await work();}finally{runActive=false;}
   },
   recordCheckpoint:async event=>{
    need(runActive,"Run checkpoint outside lease");
    return guarded(async()=>{
     const before=await runs.read();
     await runs.advance({expectedBlobSha:before.blobSha,expectedRevision:before.state.journal.revision,event});
     return true;
    });
   },
   readLedger:async()=>guarded(async()=>(await requests.read()).rows),
   withExclusiveLease:async work=>{
    need(runActive&&!requestScope&&!poisoned,"Request lease unavailable");
    const before=await guarded(()=>requests.read());
    const scope={before,used:false};requestScope=scope;
    try{
     const result=await work(before.rows.map(row=>Object.freeze({...row})));
     need(!poisoned,"Shared request persistence unconfirmed");
     await guarded(async()=>true);
     return result;
    }finally{requestScope=null;}
   },
   persistReservation:async reservation=>{
    need(requestScope&&!requestScope.used&&!poisoned,"Request reservation unavailable");
    requestScope.used=true;
    return guarded(async()=>{
     const {blobSha,revision}=requestScope.before;
     await requests.reserve({expectedBlobSha:blobSha,expectedRevision:revision,reservation});
     return true;
    });
   },
   appendEvidence:change=>guarded(async()=>{
    need(!poisoned&&await appendEvidence(change)===true,"Canonical evidence append unconfirmed");
    const after=await readContext();
    need(exact(after.batches,change.batches),"Canonical evidence readback mismatch");
    return true;
   })
  });
  need(!poisoned,"Shared monitoring state unconfirmed");
  const terminal=replayMonitoringRunJournal((await readRuns()).state.journal).at(-1);
  need(terminal?.runId===runId&&terminal.status==="finished","Run terminal checkpoint unconfirmed");
  // Notification delivery is separately gated, and cannot proceed after
  // source monitoring has been disabled in a fresh configuration snapshot.
  if(pendingOnly===true)return {status:"finished",run:result};
  const delivery=await deliverCanonicalMonitoringUnderLease({storage,readContext,notificationsEnabled:notificationsEnabled===true&&initial.config.enabled===true&&initial.config.approvedForNetwork===true,email,clock,assertOwned});
  return {status:"finished",run:result,delivery};
}

 // Separate notification boundary for publication recovery without retrieval.
export async function deliverCanonicalMonitoringUnderLease({storage,readContext,notificationsEnabled=false,email,clock=Date.now,assertOwned}){
 need(typeof assertOwned==="function"&&typeof readContext==="function","Canonical notification controls required");
 let poisoned=false;
 const guarded=async work=>{try{await assertOwned();const result=await work();await assertOwned();return result;}catch(error){poisoned=true;throw error;}};
 const reviews=createSharedMonitoringStore({...storage,kind:"reviews"});
 const provider=createSharedProviderJournal(storage);
 const initial=await guarded(readContext);
 const finalContext=await guarded(readContext);
  const send=notificationsEnabled===true?createMonitoringResendTransport({
   ...email,enabled:true,clock,
   journal:{
    reserve:input=>guarded(()=>{
     need(!poisoned,"Shared notification state unconfirmed");
     return provider.reserve(input);
    }),
    accept:input=>guarded(()=>provider.accept(input))
   },
   fetchImpl:(...args)=>guarded(()=>{
    need(!poisoned,"Shared notification state unconfirmed");
    return (email?.fetchImpl??globalThis.fetch)(...args);
   })
  }):null;
  const delivery=await deliverMonitoringReviews({
   enabled:notificationsEnabled===true&&initial.config.enabled===true&&initial.config.approvedForNetwork===true&&finalContext.config.enabled===true&&finalContext.config.approvedForNetwork===true,
   batches:finalContext.batches,clock,send,
   store:{
    read:async()=>guarded(async()=>(await reviews.read()).state.journal),
    advance:async({expectedRevision,event})=>guarded(async()=>{
     const before=await reviews.read();
     need(before.state.journal.revision===expectedRevision,"Stale review revision");
     await reviews.advance({expectedBlobSha:before.blobSha,expectedRevision,event});
     return true;
    })
   }
  });
  need(!poisoned,"Shared notification state unconfirmed");
 return delivery;
}
