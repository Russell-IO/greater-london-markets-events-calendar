// Clear operational pending records only after a durable published journal
// entry and independent immutable merge/current-main readback.
import {isDeepStrictEqual as equal} from "node:util";
import {validateMonitoringPendingState} from "./sourceMonitoringPendingState.js";
import {replayMonitoringPublicationJournal} from "./sourceMonitoringPublicationJournal.js";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export async function clearPublishedMonitoringPending({store,publicationStore,reader,isAncestor,assertOwned}){
 await assertOwned();
 const before=await store.read(),state=before.state.journal;
 const records=validateMonitoringPendingState(state);
 if(!records.length)return {status:"idle"};
 const ids=records.map(r=>r.observation.id);
 const journal=await publicationStore.read();
 const entries=replayMonitoringPublicationJournal(journal.state.journal);
 const matches=entries.filter(e=>e.status==="published"&&e.baseCommit===state.baseCommit&&equal([...e.observationIds].sort(),[...ids].sort()));
 need(matches.length===1,"Pending evidence lacks unique confirmed publication");
 const entry=matches[0],main=await reader.mainHead();
 need(await isAncestor(entry.mergeCommit,main)===true,"Published merge absent from main");
 for(const commit of [entry.mergeCommit,main]){
  const snapshot=await reader.snapshot(commit);
  need(snapshot.commitSha===commit,"Publication snapshot identity mismatch");
  deriveMonitoringReviewQueue(snapshot.files.map(f=>f.batch));
  for(const record of records){
   const files=snapshot.files.filter(f=>f.path===record.path);
   need(files.length===1&&files[0].batch.observations.filter(o=>o.id===record.observation.id).length===1&&equal(files[0].batch.observations.find(o=>o.id===record.observation.id),record.observation),"Pending observation absent or changed");
  }
 }
 need(await reader.mainHead()===main,"Main advanced during pending cleanup");
 await assertOwned();
 await store.advance({expectedBlobSha:before.blobSha,expectedRevision:state.revision,event:{type:"clear-published",mergeCommit:entry.mergeCommit,observationIds:ids}});
 await assertOwned();
 const after=await store.read();
 need(validateMonitoringPendingState(after.state.journal).length===0&&after.state.journal.revision===state.revision+1,"Pending cleanup unconfirmed");
 return {status:"cleared",mergeCommit:entry.mergeCommit,observationIds:ids};
}
