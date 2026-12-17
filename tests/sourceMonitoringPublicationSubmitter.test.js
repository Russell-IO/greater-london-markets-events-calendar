/** @jest-environment node */
import {createMonitoringPublicationSubmitter} from "../scripts/evidence/sourceMonitoringPublicationSubmitter.js";
test("rejects missing controls and invalid prepared branch before network",async()=>{
 expect(()=>createMonitoringPublicationSubmitter({})).toThrow("controls");
 const fetchImpl=jest.fn(),reader={snapshot:jest.fn(),changedPaths:jest.fn(),mainHead:jest.fn()};
 const submit=createMonitoringPublicationSubmitter({token:"fixture",reader,fetchImpl});
 await expect(submit({prepared:{status:"prepared"},branch:"main"})).rejects.toThrow("branch");
 expect(fetchImpl).not.toHaveBeenCalled();
 expect(reader.snapshot).not.toHaveBeenCalled();
});
