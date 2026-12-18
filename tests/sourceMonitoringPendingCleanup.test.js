/** @jest-environment node */
import {clearPublishedMonitoringPending} from "../scripts/evidence/sourceMonitoringPendingCleanup.js";
import {newMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
test("empty pending buffer is inert",async()=>{
 const store={read:async()=>({state:{journal:newMonitoringPendingState()}}),advance:jest.fn()};
 const isAncestor=jest.fn();
 expect(await clearPublishedMonitoringPending({store,isAncestor,assertOwned:async()=>{}})).toEqual({status:"idle"});
 expect(isAncestor).not.toHaveBeenCalled();expect(store.advance).not.toHaveBeenCalled();
});
test("corrupt pending buffer cannot be cleared",async()=>{
 const store={read:async()=>({state:{journal:{...newMonitoringPendingState(),revision:1}}}),advance:jest.fn()};
 await expect(clearPublishedMonitoringPending({store,assertOwned:async()=>{}})).rejects.toThrow("integrity");
 expect(store.advance).not.toHaveBeenCalled();
});
test("lost lease blocks even the initial read",async()=>{
 const store={read:jest.fn(),advance:jest.fn()};
 await expect(clearPublishedMonitoringPending({store,assertOwned:async()=>{throw Error("lost lease");}})).rejects.toThrow("lost lease");
 expect(store.read).not.toHaveBeenCalled();expect(store.advance).not.toHaveBeenCalled();
});
