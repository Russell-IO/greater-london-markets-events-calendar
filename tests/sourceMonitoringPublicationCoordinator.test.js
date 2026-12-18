/** @jest-environment node */
import {createMonitoringPublicationCoordinator} from "../scripts/evidence/sourceMonitoringPublicationCoordinator.js";
import {newMonitoringPublicationJournal,advanceMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
const proof={proposalDigest:"a".repeat(64),baseCommit:"b".repeat(40),headCommit:"c".repeat(40),observationIds:["monitoring:"+"d".repeat(64)]};
function fixture(){
 let journal=newMonitoringPublicationJournal();
 const store={read:async()=>({blobSha:String(journal.revision),state:{journal}}),advance:jest.fn(async({expectedRevision,event})=>{expect(expectedRevision).toBe(journal.revision);journal=advanceMonitoringPublicationJournal(journal,event);return {state:{journal}};})};
 const submit=jest.fn(async()=>({proposalDigest:proof.proposalDigest,prNumber:42}));
 const reconcile=jest.fn(async()=>({status:"pending"}));
 const ensureBranch=jest.fn(async()=>true),assertOwned=jest.fn(async()=>{});
 const coordinator=createMonitoringPublicationCoordinator({store,submit,reconcile,ensureBranch,assertOwned,clock:()=>100});
 return {coordinator,store,submit,reconcile,ensureBranch,assertOwned};
}
test("durable preparation, submission, pending and publication are separate",async()=>{
 const f=fixture();expect(await f.coordinator.resume()).toEqual({status:"idle"});
 await f.coordinator.recordPrepared(proof);
 expect(await f.coordinator.resume()).toEqual({status:"submitted",prNumber:42});
 expect(await f.coordinator.resume()).toEqual({status:"pending",prNumber:42});
 f.reconcile.mockResolvedValue({status:"published",proposalDigest:proof.proposalDigest,observationIds:proof.observationIds,mergeCommit:"e".repeat(40)});
 expect((await f.coordinator.resume()).status).toBe("published");
 expect(await f.coordinator.resume()).toEqual({status:"idle"});expect(f.submit).toHaveBeenCalledTimes(1);
});
test("failed submission retains prepared state for recovery",async()=>{
 const f=fixture();await f.coordinator.recordPrepared(proof);
 f.submit.mockRejectedValueOnce(Error("uncertain"));
 await expect(f.coordinator.resume()).rejects.toThrow("uncertain");
 expect((await f.store.read()).state.journal.revision).toBe(1);
 expect(await f.coordinator.resume()).toEqual({status:"submitted",prNumber:42});
});
test("lost lease blocks submission",async()=>{
 const f=fixture();await f.coordinator.recordPrepared(proof);
 f.assertOwned.mockRejectedValue(Error("lost lease"));
 await expect(f.coordinator.resume()).rejects.toThrow("lost lease");expect(f.submit).not.toHaveBeenCalled();
});
