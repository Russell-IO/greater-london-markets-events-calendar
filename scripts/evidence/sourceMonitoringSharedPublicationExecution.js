// Concrete publication-aware engine. No scheduler or live activation here.
import {createSharedMonitoringLease} from "./sourceMonitoringSharedStore.js";
import {createMonitoringPublicationControls} from "./sourceMonitoringPublicationControls.js";
import {executeMonitoringPublicationLifecycle} from "./sourceMonitoringPublicationLifecycle.js";
import {executeMonitoringUnderLease,deliverCanonicalMonitoringUnderLease} from "./sourceMonitoringSharedExecution.js";
export async function executeSharedPublicationMonitoring({enabled=false,storage,holder,runId,publication,readContext,notificationsEnabled=false,email,clock=Date.now,createResolver,request,wait}={}){
 if(enabled!==true)return {status:"disabled"};
 if(typeof readContext!=="function")throw Error("Authoritative monitoring context required");
 const lease=createSharedMonitoringLease({...storage,holder,clock});
 return lease.withLease(async({assertOwned})=>{
  const controls=createMonitoringPublicationControls({...publication,storage,clock,assertOwned});
  const canonical=async()=>{
   await assertOwned();
   const commit=await controls.reader.mainHead();
   const context=await readContext(commit);
   const snapshot=await controls.reader.snapshot(commit);
   if(snapshot.commitSha!==commit||await controls.reader.mainHead()!==commit)throw Error("Canonical context advanced");
   await assertOwned();
   return {...context,batches:snapshot.files.map(f=>f.batch)};
  };
  return executeMonitoringPublicationLifecycle({controls,assertOwned,
   run:({baseCommit,readPending,appendPending})=>executeMonitoringUnderLease({
    storage,runId,clock,createResolver,request,wait,assertOwned,pendingOnly:true,notificationsEnabled:false,
    readContext:async()=>{
     const context=await readContext(baseCommit);
     const pending=await readPending();
     if(pending.base.commitSha!==baseCommit||await controls.reader.mainHead()!==baseCommit)throw Error("Pending context base advanced");
     return {...context,batches:pending.batches};
    },
    appendEvidence:appendPending
   }),
   notify:()=>deliverCanonicalMonitoringUnderLease({storage,readContext:canonical,notificationsEnabled,email,clock,assertOwned})
  });
 });
}
