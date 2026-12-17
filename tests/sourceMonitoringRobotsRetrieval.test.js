/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {EventEmitter} from "node:events";
import {createHash} from "node:crypto";
import {retrieveMonitoringRobots} from "../scripts/evidence/sourceMonitoringRobotsRetrieval.js";
import {deriveMonitoringApproval} from "../scripts/evidence/sourceMonitoringAccess.js";
import {createMonitoringLedger,initializeMonitoringLedger} from "../scripts/evidence/sourceMonitoringLedger.js";
import {reserveRequest} from "../scripts/evidence/sourceMonitoringRequestPolicy.js";

const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId,sourceUrl=sourceId.slice(7),url=new URL(sourceUrl).origin+"/robots.txt";
const now=Date.parse("2026-12-23T12:00:00Z");
const terms={sourceId,url,kind:"robots",allowed:true,reviewRef:"synthetic robots review",reviewedAt:now-1000,expiresAt:now+60000};
const body=Buffer.from("User-agent: *\nDisallow:\n");
let root,ledgerDir;
beforeEach(async()=>{
 root=await mkdtemp(join(tmpdir(),"monitoring-robots-"));
 ledgerDir=join(root,"ledger");
 await initializeMonitoringLedger(ledgerDir);
});
afterEach(async()=>rm(root,{recursive:true,force:true}));

function fixture({status=200,contentType="text/plain",bytes=body}={}){
 const request=jest.fn((options,callback)=>{
  const req=new EventEmitter();
  req.destroy=jest.fn();
  req.end=()=>{
   const response=new EventEmitter();
   Object.assign(response,{statusCode:status,socket:{remoteAddress:"8.8.8.8"},headers:{"content-type":contentType,location:"https://example.org/robots.txt"},complete:true,destroy:jest.fn()});
   callback(response);
   response.emit("data",bytes);
   response.emit("end");
  };
  return req;
 });
 return {config,sourceId,terms,runId:"robots",runStartedAt:now,clock:()=>now,
  ...createMonitoringLedger(ledgerDir),request,
  createResolver:jest.fn(()=>({resolve4:async()=>["8.8.8.8"],cancel:()=>{}}))};
}
test("disabled or unapproved robots access does not resolve or request",async()=>{
 const input=fixture();
 expect(await retrieveMonitoringRobots({...input,config:original})).toMatchObject({kind:"access-refused",reason:"disabled"});
 expect(await retrieveMonitoringRobots({...input,terms:{...terms,kind:"source"}})).toMatchObject({kind:"access-refused",reason:"terms-not-approved"});
 expect(input.createResolver).not.toHaveBeenCalled();
 expect(input.request).not.toHaveBeenCalled();
 expect(await input.readLedger()).toEqual([]);
});
test("exact robots retrieval consumes shared budget and enables separate source review",async()=>{
 const input=fixture();
 const robots=await retrieveMonitoringRobots(input);
 expect(robots).toMatchObject({kind:"http",status:200,url,sourceId,retrievedAt:now,rawDigest:createHash("sha256").update(body).digest("hex")});
 expect(input.request.mock.calls[0][0].path).toBe("/robots.txt");
 const ledger=await createMonitoringLedger(ledgerDir).readLedger();
 expect(ledger).toMatchObject([{kind:"robots",sourceId,runId:"robots",at:now}]);
 const reviewed=deriveMonitoringApproval({config,sourceId,url:sourceUrl,kind:"source",terms:{...terms,url:sourceUrl,kind:"source"},robots,now});
 expect(reviewed.allowed).toBe(true);
 const context={config,sourceId,url:sourceUrl,kind:"source",approvals:[reviewed.approval],addresses:["8.8.8.8"],runId:"robots",runStartedAt:now,ledger};
 expect(reserveRequest({...context,now}).reason).toBe("host-spacing");
 expect(reserveRequest({...context,now:now+10000}).allowed).toBe(true);
 expect((await retrieveMonitoringRobots({...input,...createMonitoringLedger(ledgerDir)})).kind).toBe("budget-deferred");
 expect(input.request).toHaveBeenCalledTimes(1);
});
test.each([302,404,429,503])("HTTP %i is not an approval or redirect follow",async status=>{
 const input=fixture({status});
 const robots=await retrieveMonitoringRobots(input);
 expect(robots).toEqual({kind:"http",status,sourceId,url,retrievedAt:now});
 expect(deriveMonitoringApproval({config,sourceId,url:sourceUrl,kind:"source",terms:{...terms,url:sourceUrl,kind:"source"},robots,now}).allowed).toBe(false);
 expect(input.request).toHaveBeenCalledTimes(1);
 expect(await input.readLedger()).toHaveLength(1);
});
test("non-text response is refused and remains charged",async()=>{
 const input=fixture({contentType:"text/html"});
 expect(await retrieveMonitoringRobots(input)).toEqual({kind:"invalid-response",reason:"invalid-robots-body"});
 expect(await input.readLedger()).toHaveLength(1);
});
