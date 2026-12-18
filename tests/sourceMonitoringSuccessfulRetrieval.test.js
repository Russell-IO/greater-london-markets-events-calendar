/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {EventEmitter} from "node:events";
import {monitorOneSource} from "../scripts/evidence/sourceMonitoringPipeline.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const sourceId=config.sources[0].sourceId,url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const digest=body=>createHash("sha256").update(body).digest("hex");
test("approved synthetic retrieval retains cross-year evidence after reservation",async()=>{
 const anchor={id:config.sources[0].anchorObservationId,sourceId,url,publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 const batches=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
 const robotsBody=Buffer.from("User-agent: *\nDisallow:\n");
 const body=Buffer.from("<h1>Festive opening times 2026</h1><p>Normal opening hours apply.</p><p>The following exceptions apply:</p><p>25 December closed</p><p>1 January 2027 closed</p><h2>Explore the market</h2>");
 const ledger=[];
 const request=jest.fn((options,callback)=>{
  expect(ledger).toHaveLength(1);
  const req=new EventEmitter();
  req.destroy=jest.fn();
  req.end=()=>{
   const response=new EventEmitter();
   Object.assign(response,{statusCode:200,socket:{remoteAddress:"8.8.8.8"},headers:{"content-type":"text/html"},complete:true,destroy:jest.fn()});
   callback(response);
   response.emit("data",body);
   response.emit("end");
  };
  return req;
 });
 const appendEvidence=jest.fn(async()=>true);
 const result=await monitorOneSource({
  config:{...config,enabled:true,approvedForNetwork:true},sourceId,batches,report:{rows:[]},
  terms:{sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic fixture",reviewedAt:now-1000,expiresAt:now+60000},
  robots:{sourceId,url:new URL(url).origin+"/robots.txt",kind:"http",status:200,body:robotsBody,rawDigest:digest(robotsBody),contentType:"text/plain",retrievedAt:now-1000},
  runId:"fixture",runStartedAt:now,clock:()=>now,
  readLedger:async()=>ledger,withExclusiveLease:async fn=>fn(ledger.slice()),
  persistReservation:async reservation=>{ledger.push(reservation);return true;},
  createResolver:()=>({resolve4:async()=>["8.8.8.8"],cancel:()=>{}}),request,appendEvidence
 });
 expect(request).toHaveBeenCalledTimes(1);
 expect(result.observation.monitoring.retrieval).toBe("success");
 expect(result.observation.monitoring.content).toBe("baseline-established");
 expect(result.observation.monitoring.extractedYears).toEqual([2026,2027]);
 expect(result.observation.monitoring.rawDigest).toBe(digest(body));
 expect(result.observation.monitoring.accessEvidence).toMatchObject({sourceId,url,robotsUrl:new URL(url).origin+"/robots.txt",retrievedAt:now-1000,rawDigest:digest(robotsBody),termsReviewRef:"synthetic fixture"});
 expect(result.observation.monitoring.accessEvidence).not.toHaveProperty("body");
 expect(appendEvidence).toHaveBeenCalledTimes(1);
 expect(appendEvidence.mock.calls[0][0].accessEvidence).toEqual(result.observation.monitoring.accessEvidence);
 expect(batches[0].observations).toEqual([anchor]);
});
