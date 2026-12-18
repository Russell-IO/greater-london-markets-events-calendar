/** @jest-environment node */
import {createMonitoringPreparedBranchRecovery} from "../scripts/evidence/sourceMonitoringPreparedBranchRecovery.js";
test("invalid prepared branch cannot perform network activity",async()=>{
 const fetchImpl=jest.fn(),reader={snapshot:jest.fn(),changedPaths:jest.fn(),mainHead:jest.fn()};
 const ensure=createMonitoringPreparedBranchRecovery({token:"fixture",reader,assertOwned:async()=>{},fetchImpl});
 await expect(ensure({status:"prepared",baseCommit:"a".repeat(40),headCommit:"b".repeat(40)},"main")).rejects.toThrow("identity");
 expect(fetchImpl).not.toHaveBeenCalled();expect(reader.snapshot).not.toHaveBeenCalled();
});
test("lost lease prevents recovery reads",async()=>{
 const fetchImpl=jest.fn(),reader={snapshot:jest.fn(),changedPaths:jest.fn(),mainHead:jest.fn()};
 const ensure=createMonitoringPreparedBranchRecovery({token:"fixture",reader,assertOwned:async()=>{throw Error("lost lease");},fetchImpl});
 const headCommit="b".repeat(40);
 await expect(ensure({status:"prepared",baseCommit:"a".repeat(40),headCommit},"ops/source-monitoring-evidence-"+headCommit)).rejects.toThrow("lost lease");
 expect(fetchImpl).not.toHaveBeenCalled();expect(reader.snapshot).not.toHaveBeenCalled();
});
