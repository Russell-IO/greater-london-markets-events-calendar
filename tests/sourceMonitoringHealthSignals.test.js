/** @jest-environment node */
import {createMonitoringHealthTick} from "../scripts/evidence/sourceMonitoringHealthSignals.js";
const healthUrl="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",heartbeatUrl="https://hc-ping.com/abcd1234-abcd-4321-abcd-123456789abc";
const now=Date.parse("2026-12-26T08:00:00Z"),armedAt=Date.parse("2026-12-26T00:00:00Z");
const run={runId:123,attempt:1,event:"schedule",createdAt:Date.parse("2026-12-26T06:18:00Z"),status:"completed",conclusion:"success",monitorJob:{status:"completed",conclusion:"success",result:"finished"}};
const recovery={status:"no-observed-blocker",snapshotDigest:"a".repeat(64),reasons:[],lease:null,latestRun:null,pending:{observationIds:[]},publication:null};
function fixture(){
 const readRuns=jest.fn(async()=>[run]),readRecovery=jest.fn(async()=>recovery),fetchImpl=jest.fn(async()=>new Response("OK",{status:200}));
 const options={enabled:true,armedAt,readRuns,readRecovery,healthUrl,heartbeatUrl,clock:()=>now,fetchImpl};
 return {readRuns,readRecovery,fetchImpl,options,tick:createMonitoringHealthTick(options)};
}
test("disarmed watchdog is inert, even without credentials or readers",async()=>{
 expect(await createMonitoringHealthTick()()).toEqual({status:"disabled",reason:"not-armed"});
 const f=fixture();await createMonitoringHealthTick({...f.options,enabled:false})();
 expect(f.fetchImpl).not.toHaveBeenCalled();expect(f.readRuns).not.toHaveBeenCalled();expect(f.readRecovery).not.toHaveBeenCalled();
});
test("healthy signal precedes independent heartbeat and each tick has at most two pings",async()=>{
 const f=fixture();
 expect(await f.tick()).toEqual({status:"healthy",reason:"scheduled-operation-confirmed"});
 expect(f.fetchImpl.mock.calls.map(c=>c[0])).toEqual([healthUrl,heartbeatUrl]);
 for(const [,request] of f.fetchImpl.mock.calls){expect(request.method).toBe("POST");expect(request.redirect).toBe("error");}
 expect(f.readRuns).toHaveBeenCalledWith({now,armedAt});
 expect(f.readRecovery).toHaveBeenCalledWith({now,armedAt});
});
test("missed schedule is a failed health signal but a confirmed watchdog tick",async()=>{
 const f=fixture();f.readRuns.mockResolvedValue([]);
 expect(await f.tick()).toEqual({status:"alert",reason:"scheduled-run-missed"});
 expect(f.fetchImpl.mock.calls.map(c=>c[0])).toEqual([healthUrl+"/fail",heartbeatUrl]);
});
test("reader failures produce bounded sanitized alerts",async()=>{
 const f=fixture();f.readRecovery.mockRejectedValue(Error("private token and content"));
 expect(await f.tick()).toEqual({status:"alert",reason:"journal-evidence-unavailable"});
 expect(f.fetchImpl.mock.calls[0][1].body).toBe("Source monitoring: alert / journal-evidence-unavailable");
 expect(f.fetchImpl.mock.calls[0][0]).toBe(healthUrl+"/fail");
});
test("unconfirmed health signal never acknowledges heartbeat or retries",async()=>{
 const f=fixture();f.fetchImpl.mockResolvedValueOnce(new Response("unavailable",{status:503}));
 await expect(f.tick()).rejects.toThrow("health signal unconfirmed");
 expect(f.fetchImpl).toHaveBeenCalledTimes(1);
});
test("heartbeat failure is not suppressed or retried",async()=>{
 const f=fixture();f.fetchImpl.mockResolvedValueOnce(new Response("OK",{status:200})).mockRejectedValueOnce(Error("private URL"));
 await expect(f.tick()).rejects.toThrow("heartbeat signal transport uncertain");
 expect(f.fetchImpl).toHaveBeenCalledTimes(2);
});
test("only distinct exact managed check URLs are accepted",()=>{
 const f=fixture();
 expect(()=>createMonitoringHealthTick({...f.options,heartbeatUrl:healthUrl})).toThrow("Invalid");
 expect(()=>createMonitoringHealthTick({...f.options,healthUrl:healthUrl+"/fail"})).toThrow("Invalid");
 expect(()=>createMonitoringHealthTick({...f.options,healthUrl:"https://example.org"})).toThrow("Invalid");
});
