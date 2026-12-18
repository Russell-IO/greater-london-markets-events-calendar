// Concrete publication-aware engine. No scheduler or live activation here.
import {createSharedMonitoringLease,createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {replayMonitoringRunJournal} from "./sourceMonitoringRunJournal.js";
import {createMonitoringPublicationControls} from "./sourceMonitoringPublicationControls.js";
import {executeMonitoringPublicationLifecycle} from "./sourceMonitoringPublicationLifecycle.js";
import {executeMonitoringUnderLease,deliverCanonicalMonitoringUnderLease} from "./sourceMonitoringSharedExecution.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=value=>typeof value==="string"&&/^[a-f0-9]{40}$/.test(value);

// readContext must load config, reviewed source permissions and claim report
// from the requested immutable main commit, never from a proposal branch.
// Evidence itself is read independently by the publication controls.
export async function executeSharedPublicationMonitoring({enabled=false,storage,holder,runId,readContext,publication,notificationsEnabled=false,email,clock=Date.now,createResolver,request,wait}={}){
 if(enabled!==true)return {status:"disabled"};
 need(typeof readContext==="function","Authoritative monitoring context required");
 need(typeof clock==="function"&&publication&&typeof publication.token==="string","Missing protected monitoring controls");
 const lease=createSharedMonitoringLease({...storage,holder,clock});
 return lease.withLease(({assertOwned})=>{
  const controls=createMonitoringPublicationControls({...publication,storage,clock,assertOwned});
  return executeSharedPublicationMonitoringUnderLease({controls,storage,runId,readContext,notificationsEnabled,email,clock,createResolver,request,wait,assertOwned});
 });
}

// Composition boundary for synthetic integration tests and the lease owner.
export async function executeSharedPublicationMonitoringUnderLease({controls,storage,runId,readContext,notificationsEnabled=false,email,clock=Date.now,createResolver,request,wait,assertOwned}){
 need(typeof assertOwned==="function"&&typeof readContext==="function","Missing protected monitoring context");
 await assertOwned();
 // Recovery may publish only after an interrupted run has been reconciled.
 const runs=createSharedMonitoringStore({...storage,kind:"runs"});
 const prior=replayMonitoringRunJournal((await runs.read()).state.journal);
 need(!prior.length||["finished","reconciled"].includes(prior.at(-1).status),"Prior monitoring run unresolved");
 await assertOwned();
 const reader=controls.reader;
 let runApproved=true,firstRead=true;
 async function currentContext(commitSha,loadBatches){
  await assertOwned();
  need(sha(commitSha)&&await reader.mainHead()===commitSha,"Monitoring main head changed");
  const context=await readContext(commitSha);
  need(context?.commitSha===commitSha&&Array.isArray(context.report?.rows)&&Array.isArray(context.sourceReviews)&&context.config,"Unconfirmed pinned monitoring context");
  const batches=await loadBatches();
  need(Array.isArray(batches)&&await reader.mainHead()===commitSha,"Monitoring main head changed");
  await assertOwned();
  return {...context,batches};
 }
 return executeMonitoringPublicationLifecycle({controls,assertOwned,
  run:({baseCommit,readPending,appendPending})=>executeMonitoringUnderLease({
   storage,runId,clock,createResolver,request,wait,assertOwned,pendingOnly:true,notificationsEnabled:false,
   readContext:async()=>{
    const context=await currentContext(baseCommit,async()=>{
     const pending=await readPending();
     need(pending?.base?.commitSha===baseCommit,"Pending monitoring base mismatch");
     return pending.batches;
    });
    if(firstRead){runApproved=context.config.enabled===true&&context.config.approvedForNetwork===true;firstRead=false;}
    return context;
   },
   appendEvidence:appendPending
  }),
  notify:()=>deliverCanonicalMonitoringUnderLease({storage,clock,email,assertOwned,notificationsEnabled:notificationsEnabled===true&&runApproved,
   readContext:async()=>{
    const commitSha=await reader.mainHead();
    return currentContext(commitSha,async()=>{
     const snapshot=await reader.snapshot(commitSha);
     need(snapshot?.commitSha===commitSha&&Array.isArray(snapshot.files),"Canonical monitoring snapshot mismatch");
     return snapshot.files.map(file=>file.batch);
    });
   }
  })
 });
}
