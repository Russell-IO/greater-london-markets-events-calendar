/** @jest-environment node */
import {createMonitoringEvidenceStager} from "../scripts/evidence/sourceMonitoringEvidenceStager.js";
test("invalid staging controls or proposal cannot write Git objects",async()=>{
 expect(()=>createMonitoringEvidenceStager({})).toThrow("controls");
 const fetchImpl=jest.fn(),reader={snapshot:jest.fn(),changedPaths:jest.fn(),mainHead:jest.fn()};
 const stage=createMonitoringEvidenceStager({token:"fixture",reader,fetchImpl});
 await expect(stage({baseCommit:"main",files:[],recordPrepared:async()=>true})).rejects.toThrow("proposal");
 expect(fetchImpl).not.toHaveBeenCalled();
});
test("invalid canonical amendment is rejected before any write",async()=>{
 const fetchImpl=jest.fn(),baseCommit="a".repeat(40);
 const reader={snapshot:async()=>({commitSha:baseCommit,files:[]}),changedPaths:jest.fn(),mainHead:jest.fn()};
 const stage=createMonitoringEvidenceStager({token:"fixture",reader,fetchImpl});
 await expect(stage({baseCommit,files:[],recordPrepared:async()=>true})).rejects.toThrow("snapshot");
 expect(fetchImpl).not.toHaveBeenCalled();
});
