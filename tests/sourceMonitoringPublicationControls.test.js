/** @jest-environment node */
import {createMonitoringPublicationControls} from "../scripts/evidence/sourceMonitoringPublicationControls.js";
test("publication controls require a lease before any network access",()=>{
 const fetchImpl=jest.fn();
 expect(()=>createMonitoringPublicationControls({fetchImpl})).toThrow("Publication lease required");
 expect(fetchImpl).not.toHaveBeenCalled();
});
