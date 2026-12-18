/** @jest-environment node */
import {executeSharedPublicationMonitoring} from "../scripts/evidence/sourceMonitoringSharedPublicationExecution.js";
test("disabled publication engine is inert",async()=>{
 const readContext=jest.fn();
 expect(await executeSharedPublicationMonitoring({readContext})).toEqual({status:"disabled"});
 expect(readContext).not.toHaveBeenCalled();
});
test("enabled engine requires authoritative context before storage access",async()=>{
 await expect(executeSharedPublicationMonitoring({enabled:true})).rejects.toThrow("Authoritative monitoring context required");
});
