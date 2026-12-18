/** @jest-environment node */
import {readFileSync} from "node:fs";
import {resolveMonitoringAddresses} from "../scripts/evidence/sourceMonitoringDns.js";
import {reserveRequest} from "../scripts/evidence/sourceMonitoringRequestPolicy.js";
const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId,url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const approval={sourceId,url,kind:"source",termsAllowed:true,robotsAllowed:true,reviewRef:"synthetic",reviewedAt:now-1000,expiresAt:now+60000};
const context={config,sourceId,url,kind:"source",approvals:[approval],runId:"fixture",runStartedAt:now-1000};
const mock=addresses=>({resolve4:jest.fn(async()=>addresses),cancel:jest.fn()});
const call=(resolver,overrides={})=>resolveMonitoringAddresses({context,ledger:[],clock:()=>now,createResolver:()=>resolver,...overrides});
test("disabled, unapproved and budget-blocked sources perform no DNS query",async()=>{
 const resolver=mock(["1.1.1.1"]);
 const createResolver=jest.fn(()=>resolver);
 expect(await call(resolver,{context:{...context,config:original},createResolver})).toEqual({allowed:false,reason:"disabled"});
 expect(await call(resolver,{context:{...context,approvals:[]},createResolver})).toEqual({allowed:false,reason:"access-not-approved"});
 const ledger=[{reservationId:"earlier:0",runId:"earlier",hostname:"boroughmarket.org.uk",at:now-1000}];
 expect(await call(resolver,{ledger,createResolver})).toEqual({allowed:false,reason:"host-spacing"});
 expect(createResolver).not.toHaveBeenCalled();
});
test("resolve exact approved hostname, validate all answers and pass to pinned reservation",async()=>{
 const resolver=mock(["1.1.1.1","8.8.8.8","1.1.1.1"]);
 const result=await call(resolver);
 expect(result).toEqual({allowed:true,addresses:["1.1.1.1","8.8.8.8"]});
 expect(resolver.resolve4).toHaveBeenCalledWith("boroughmarket.org.uk");
 expect(resolver.resolve4).toHaveBeenCalledTimes(1);
 const reservation=reserveRequest({...context,ledger:[],now,addresses:result.addresses});
 expect(reservation.request.pinnedAddress).toBe("1.1.1.1");
});
test.each([[],["127.0.0.1"],["1.1.1.1","10.0.0.1"],["::1"],Array(65).fill("1.1.1.1")].map(addresses=>[addresses]))("reject unsafe or excessive answer set %p",async addresses=>{
 expect(await call(mock(addresses))).toEqual({allowed:false,reason:"unsafe-dns"});
});
test("failure does not fall back or retry",async()=>{
 const resolver=mock([]);
 resolver.resolve4.mockRejectedValue(Error("synthetic NXDOMAIN"));
 expect(await call(resolver)).toEqual({allowed:false,reason:"dns-failure"});
 expect(resolver.resolve4).toHaveBeenCalledTimes(1);
});
test("deadline cancels stalled resolver",async()=>{
 const resolver=mock([]);
 resolver.resolve4.mockImplementation(()=>new Promise(()=>{}));
 const short={...context,config:{...config,budget:{...config.budget,maxRunMinutes:1}},runStartedAt:now-59995};
 expect(await call(resolver,{context:short})).toEqual({allowed:false,reason:"dns-timeout"});
 expect(resolver.cancel).toHaveBeenCalledTimes(1);
});
test("late result or expired approval cannot authorize a request",async()=>{
 const resolver=mock(["1.1.1.1"]);
 const ticks=[now,now+5000];
 expect(await call(resolver,{clock:()=>ticks.shift()})).toEqual({allowed:false,reason:"dns-timeout"});
 const earlyExpiry={...context,approvals:[{...approval,expiresAt:now+100}]};
 const times=[now,now+100];
 expect(await call(resolver,{context:earlyExpiry,clock:()=>times.shift()})).toEqual({allowed:false,reason:"access-not-approved"});
});
