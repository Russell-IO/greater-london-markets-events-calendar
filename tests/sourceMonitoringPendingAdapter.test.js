/** @jest-environment node */
import {newMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
import {reconstructMonitoringPending,createMonitoringPendingAdapter} from "../scripts/evidence/sourceMonitoringPendingAdapter.js";
const baseCommit="a".repeat(40),base={commitSha:baseCommit,files:[{path:"b",batch:{observations:[]}},{path:"a",batch:{observations:[]}}]};
test("empty pending state returns sorted independent snapshot",()=>{
 const files=reconstructMonitoringPending(base,newMonitoringPendingState());
 expect(files.map(f=>f.path)).toEqual(["a","b"]);files[0].batch.observations.push({});
 expect(base.files[1].batch.observations).toEqual([]);
});
test("empty adapter has no proposal and rejects invalid append without write",async()=>{
 const store={read:async()=>({state:{journal:newMonitoringPendingState()}}),advance:jest.fn()};
 const adapter=createMonitoringPendingAdapter({store,reader:{snapshot:async()=>base},assertOwned:async()=>{},baseCommit});
 expect(await adapter.proposal()).toBeNull();
 await expect(adapter.append({})).rejects.toThrow("Pending append rejected");
 expect(store.advance).not.toHaveBeenCalled();
});
