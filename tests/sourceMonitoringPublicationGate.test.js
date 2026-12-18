/** @jest-environment node */
import {advanceMonitoringPublicationGate} from "../scripts/evidence/sourceMonitoringPublicationGate.js";
import {newMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
import {newMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
test("empty journals permit a new run without external work",async()=>{
 const stage=jest.fn(),cleanup=jest.fn(),coordinator={resume:jest.fn()};
 const result=await advanceMonitoringPublicationGate({pendingStore:{read:async()=>({state:{journal:newMonitoringPendingState()}})},publicationStore:{read:async()=>({state:{journal:newMonitoringPublicationJournal()}})},stage,cleanup,coordinator,assertOwned:async()=>{}});
 expect(result).toEqual({status:"ready"});expect(stage).not.toHaveBeenCalled();expect(cleanup).not.toHaveBeenCalled();expect(coordinator.resume).not.toHaveBeenCalled();
});
test("lost lease prevents reading operational journals",async()=>{
 const pendingStore={read:jest.fn()};
 await expect(advanceMonitoringPublicationGate({pendingStore,assertOwned:async()=>{throw Error("lost lease");}})).rejects.toThrow("lost lease");
 expect(pendingStore.read).not.toHaveBeenCalled();
});
