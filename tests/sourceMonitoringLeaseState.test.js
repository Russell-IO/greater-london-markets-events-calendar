/** @jest-environment node */
import {newMonitoringLeaseState,replayMonitoringLeaseState,advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
const acquire={type:"acquire",holder:"workflow:123:1",leaseId:"12345678-abcd-4321-abcd-123456789abc",at:1000};
const second={...acquire,holder:"workflow:124:1",leaseId:"12345678-abcd-4321-abcd-123456789abd",at:2000};
const release={...acquire,type:"release",at:1500};
const advance=advanceMonitoringLeaseState;
test("single durable owner, release and fresh acquisition",()=>{
 const initial=newMonitoringLeaseState();
 const held=advance(initial,acquire);
 expect(replayMonitoringLeaseState(held)).toEqual({holder:acquire.holder,leaseId:acquire.leaseId,acquiredAt:1000});
 const free=advance(held,release);
 expect(replayMonitoringLeaseState(free)).toBeNull();
 expect(replayMonitoringLeaseState(initial)).toBeNull();
 expect(replayMonitoringLeaseState(advance(free,second)).holder).toBe(second.holder);
});
test("no stale-time takeover or reused lease identity",()=>{
 const held=advance(newMonitoringLeaseState(),acquire);
 expect(()=>advance(held,{...second,at:1000+365*86400000})).toThrow("already held");
 const free=advance(held,release);
 expect(()=>advance(free,{...acquire,at:2000})).toThrow("reused");
});
test("wrong owner or stale lease cannot release current owner",()=>{
 const held=advance(newMonitoringLeaseState(),acquire);
 expect(()=>advance(held,{...release,holder:second.holder})).toThrow("owner mismatch");
 expect(()=>advance(held,{...release,leaseId:second.leaseId})).toThrow("owner mismatch");
 const next=advance(advance(held,release),second);
 expect(()=>advance(next,{...release,at:3000})).toThrow("owner mismatch");
});
test("explicit reconciliation requires reviewed evidence reference",()=>{
 const held=advance(newMonitoringLeaseState(),acquire);
 const reconciliation={...release,type:"reconcile",evidenceDigest:"a".repeat(64)};
 expect(()=>advance(held,{...reconciliation,evidenceDigest:"bad"})).toThrow("reconciliation");
 const free=advance(held,reconciliation);
 expect(replayMonitoringLeaseState(free)).toBeNull();
 expect(free.events).toEqual([acquire,reconciliation]);
 expect(replayMonitoringLeaseState(advance(free,second)).holder).toBe(second.holder);
});
test("malformed, corrupt and chronologically invalid histories fail closed",()=>{
 const held=advance(newMonitoringLeaseState(),acquire);
 expect(()=>advance(held,{...release,at:999})).toThrow("chronology");
 expect(()=>advance(held,{...release,extra:"not allowed"})).toThrow("release");
 expect(()=>replayMonitoringLeaseState({...held,revision:0})).toThrow("state");
 expect(()=>replayMonitoringLeaseState({...held,events:[]})).toThrow("state");
});
