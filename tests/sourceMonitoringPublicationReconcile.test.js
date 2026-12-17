/** @jest-environment node */
import {reconcileMonitoringPublication} from "../scripts/evidence/sourceMonitoringPublicationReconcile.js";
const pending={status:"submitted",prNumber:42};
test("open PR stays pending without reading canonical evidence",async()=>{
 const reader={snapshot:jest.fn()};
 expect(await reconcileMonitoringPublication({pending,reader,inspectMerge:async()=>({state:"open",merged:false}),isAncestor:jest.fn()})).toEqual({status:"pending"});
 expect(reader.snapshot).not.toHaveBeenCalled();
});
test("closed unmerged PR requires recovery rather than resubmission",async()=>{
 await expect(reconcileMonitoringPublication({pending,reader:{},inspectMerge:async()=>({state:"closed",merged:false}),isAncestor:jest.fn()})).rejects.toThrow("reviewed recovery");
});
test("unsubmitted publication cannot be reconciled",async()=>{
 const inspectMerge=jest.fn();
 await expect(reconcileMonitoringPublication({pending:{...pending,status:"prepared"},reader:{},inspectMerge,isAncestor:jest.fn()})).rejects.toThrow("Invalid pending");
 expect(inspectMerge).not.toHaveBeenCalled();
});
