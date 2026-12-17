/** @jest-environment node */
import {monitoringRequestState,validateMonitoringRequestState,appendMonitoringReservation} from "../scripts/evidence/sourceMonitoringLedger.js";
import {newMonitoringProviderState,validateMonitoringProviderState,transitionMonitoringProviderState} from "../scripts/evidence/sourceMonitoringProviderJournal.js";

const row={runId:"fixture",reservationId:"fixture:0",sourceId:"source:https://example.org/",hostname:"example.org",kind:"robots",at:1000};
const reservation={key:"source-monitoring:"+"a".repeat(64),fingerprint:"b".repeat(64),firstAttemptAt:1000};
const receipt={...reservation,providerId:"12345678-abcd-4321-abcd-123456789abc"};
test("request transition preserves exact prior history and validates sequence and checksum",()=>{
 const empty=monitoringRequestState();
 const first=appendMonitoringReservation(empty,row);
 const second=appendMonitoringReservation(first,{...row,reservationId:"fixture:1",kind:"source",at:11000});
 expect(validateMonitoringRequestState(second)).toEqual([row,{...row,reservationId:"fixture:1",kind:"source",at:11000}]);
 expect(empty.rows).toEqual([]);
 expect(first.rows).toEqual([row]);
 expect(()=>appendMonitoringReservation(first,row)).toThrow("ledger");
 expect(()=>appendMonitoringReservation(first,{...row,reservationId:"fixture:2"})).toThrow("sequence");
 expect(()=>appendMonitoringReservation({...first,checksum:"wrong"},row)).toThrow("checksum");
});
test("provider transition reserves immutable body identity and records acceptance once",()=>{
 const empty=newMonitoringProviderState();
 const first=transitionMonitoringProviderState(empty,"reserve",reservation);
 expect(first.changed).toBe(true);
 expect(validateMonitoringProviderState(empty)).toEqual([]);
 const replay=transitionMonitoringProviderState(first.state,"reserve",{...reservation,firstAttemptAt:2000});
 expect(replay).toEqual({state:first.state,record:reservation,changed:false});
 const accepted=transitionMonitoringProviderState(first.state,"accept",receipt);
 expect(accepted.changed).toBe(true);
 expect(validateMonitoringProviderState(first.state)).toEqual([reservation]);
 expect(transitionMonitoringProviderState(accepted.state,"reserve",reservation)).toEqual({state:accepted.state,record:receipt,changed:false});
 expect(transitionMonitoringProviderState(accepted.state,"accept",receipt).changed).toBe(false);
});
test("reject provider conflicts, corrupt history and missing reservation",()=>{
 const empty=newMonitoringProviderState();
 const first=transitionMonitoringProviderState(empty,"reserve",reservation);
 const accepted=transitionMonitoringProviderState(first.state,"accept",receipt);
 expect(()=>transitionMonitoringProviderState(empty,"accept",receipt)).toThrow("Missing");
 expect(()=>transitionMonitoringProviderState(first.state,"reserve",{...reservation,fingerprint:"c".repeat(64)})).toThrow("Conflicting");
 expect(()=>transitionMonitoringProviderState(accepted.state,"accept",{...receipt,providerId:"12345678-abcd-4321-abcd-123456789abd"})).toThrow("Conflicting");
 expect(()=>transitionMonitoringProviderState({...first.state,checksum:"wrong"},"reserve",reservation)).toThrow("journal");
});
