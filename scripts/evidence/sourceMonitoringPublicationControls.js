// Assemble concrete publication adapters under an existing distributed lease.
import {createSharedMonitoringStore} from "./sourceMonitoringSharedStore.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {createMonitoringMergeInspector} from "./sourceMonitoringMergeInspector.js";
import {createMonitoringPreparedBranchRecovery} from "./sourceMonitoringPreparedBranchRecovery.js";
import {createMonitoringPublicationSubmitter} from "./sourceMonitoringPublicationSubmitter.js";
import {createMonitoringEvidenceStager} from "./sourceMonitoringEvidenceStager.js";
import {createMonitoringPublicationCoordinator} from "./sourceMonitoringPublicationCoordinator.js";
import {createMonitoringPendingAdapter} from "./sourceMonitoringPendingAdapter.js";
import {clearPublishedMonitoringPending} from "./sourceMonitoringPendingCleanup.js";
import {reconcileMonitoringPublication} from "./sourceMonitoringPublicationReconcile.js";
import {advanceMonitoringPublicationGate} from "./sourceMonitoringPublicationGate.js";
export function createMonitoringPublicationControls({storage,token,requiredChecks,assertOwned,fetchImpl=globalThis.fetch,clock=Date.now}={}){
 if(typeof assertOwned!=="function")throw Error("Publication lease required");
 const guardedFetch=async(...args)=>{await assertOwned();const response=await fetchImpl(...args);await assertOwned();return response;};
 const options={token,fetchImpl:guardedFetch};
 const reader=createMonitoringPublicationReader(options);
 const {inspectMerge,isAncestor}=createMonitoringMergeInspector({...options,requiredChecks});
 const pendingStore=createSharedMonitoringStore({...storage,kind:"pending"});
 const publicationStore=createSharedMonitoringStore({...storage,kind:"publication"});
 const reconcile=pending=>reconcileMonitoringPublication({pending,reader,inspectMerge,isAncestor});
 const coordinator=createMonitoringPublicationCoordinator({store:publicationStore,assertOwned,clock,ensureBranch:createMonitoringPreparedBranchRecovery({...options,reader,assertOwned}),submit:createMonitoringPublicationSubmitter({...options,reader}),reconcile});
 const makeAdapter=baseCommit=>createMonitoringPendingAdapter({store:pendingStore,reader,assertOwned,baseCommit});
 const stage=createMonitoringEvidenceStager({...options,reader});
 const cleanup=()=>clearPublishedMonitoringPending({store:pendingStore,publicationStore,reader,isAncestor,assertOwned});
 return {reader,makeAdapter,advance:()=>advanceMonitoringPublicationGate({pendingStore,publicationStore,coordinator,makeAdapter,stage,cleanup,assertOwned})};
}
