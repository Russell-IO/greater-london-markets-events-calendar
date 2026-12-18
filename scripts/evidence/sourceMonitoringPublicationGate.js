// Publication-first gate under the same distributed lease as retrieval.
// Never start a new run while an earlier proposal or buffer is unresolved.
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {replayMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export async function advanceMonitoringPublicationGate({pendingStore,publicationStore,coordinator,makeAdapter,stage,cleanup,assertOwned}){
 await assertOwned();
 const pending=(await pendingStore.read()).state.journal;
 const records=validateMonitoringPendingState(pending);
 const entries=replayMonitoringPublicationJournal((await publicationStore.read()).state.journal);
 const active=entries.find(e=>["prepared","submitted","held"].includes(e.status));
 await assertOwned();
 if(active){
  need(records.length>0&&active.baseCommit===pending.baseCommit&&JSON.stringify([...active.observationIds].sort())===JSON.stringify(records.map(r=>r.observation.id).sort()),"Active publication does not match pending buffer");
  const result=await coordinator.resume();
  await assertOwned();
  if(result.status==="published"){
   const cleared=await cleanup();
   need(cleared.status==="cleared","Published buffer cleanup unconfirmed");
   return {status:"published",publication:result};
  }
  need(["submitted","pending","held"].includes(result.status),"Unexpected publication status");
  return result;
 }
 if(!records.length)return {status:"ready"};
 const ids=records.map(r=>r.observation.id).sort();
 const published=entries.filter(e=>e.status==="published"&&e.baseCommit===pending.baseCommit&&JSON.stringify([...e.observationIds].sort())===JSON.stringify(ids));
 if(published.length){
  need(published.length===1,"Ambiguous published buffer");
  const result=await cleanup();
  need(result.status==="cleared","Published buffer cleanup unconfirmed");
  return {status:"published",publication:result};
 }
 const proposal=await makeAdapter(pending.baseCommit).proposal();
 need(proposal&&proposal.baseCommit===pending.baseCommit&&JSON.stringify([...proposal.observationIds].sort())===JSON.stringify(ids),"Pending proposal mismatch");
 await assertOwned();
 await stage({baseCommit:proposal.baseCommit,files:proposal.files,recordPrepared:coordinator.recordPrepared});
 await assertOwned();
 const result=await coordinator.resume();
 need(result.status==="submitted","Prepared publication submission unconfirmed");
 return result;
}
