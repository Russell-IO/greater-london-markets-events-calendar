/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {EventEmitter} from "node:events";
import {monitorSourceWithRobots} from "../scripts/evidence/sourceMonitoringSequence.js";
import {monitorOneSource} from "../scripts/evidence/sourceMonitoringPipeline.js";
import {createMonitoringLedger,initializeMonitoringLedger} from "../scripts/evidence/sourceMonitoringLedger.js";
import {createCanonicalMonitoringTransaction} from "../scripts/evidence/sourceMonitoringCanonicalTransaction.js";
import {createTransactionalMonitoringAppend} from "../scripts/evidence/sourceMonitoringTransactionalAppend.js";

const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true};
const {sourceId,anchorObservationId}=config.sources[0],url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const digest=body=>createHash("sha256").update(body).digest("hex");
let root,ledgerDir,batchPath;

beforeEach(async()=>{
 root=await mkdtemp(join(tmpdir(),"monitoring-persistence-"));
 ledgerDir=join(root,"ledger");
 await initializeMonitoringLedger(ledgerDir);
 const folder=join(root,"docs/research/evidence/2027/published-verification");
 await mkdir(folder,{recursive:true});
 batchPath=join(folder,"fixture.json");
 const anchor={id:anchorObservationId,sourceId,url,publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 await writeFile(batchPath,JSON.stringify({schemaVersion:1,year:2027,observations:[anchor],checks:[]}));
});
afterEach(async()=>rm(root,{recursive:true,force:true}));

test("charges a synthetic retrieval, persists its evidence, and enforces budget across restart",async()=>{
 const robotsBody=Buffer.from("User-agent: *\nDisallow:\n");
 const body=Buffer.from("<h1>Festive opening times 2026</h1><p>Normal opening hours apply.</p><p>The following exceptions apply:</p><p>25 December closed</p><p>1 January 2027 closed</p><h2>Explore the market</h2>");
 const request=jest.fn((options,callback)=>{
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
 const createResolver=jest.fn(()=>({resolve4:async()=>["8.8.8.8"],cancel:()=>{}}));
 const run=async (at,runId)=>monitorOneSource({
  config,sourceId,batches:[JSON.parse(await readFile(batchPath,"utf8"))],report:{rows:[]},
  terms:{sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic fixture",reviewedAt:now-1000,expiresAt:now+60000},
  robots:{sourceId,url:new URL(url).origin+"/robots.txt",kind:"http",status:200,body:robotsBody,rawDigest:digest(robotsBody),contentType:"text/plain",retrievedAt:now-1000},
  runId,runStartedAt:at,clock:()=>at,
  ...createMonitoringLedger(ledgerDir),
  appendEvidence:createTransactionalMonitoringAppend({transaction:createCanonicalMonitoringTransaction(root)}),
  createResolver,request
 });
 const first=await run(now,"first");
 expect(first.observation.monitoring.retrieval).toBe("success");
 expect(first.observation.monitoring.accessEvidence.rawDigest).toBe(digest(robotsBody));
 expect(await createMonitoringLedger(ledgerDir).readLedger()).toMatchObject([{runId:"first",sourceId,kind:"source",at:now}]);
 const second=await run(now+1000,"second");
 expect(second.observation.monitoring.retrieval).toBe("budget-deferred");
 expect(second.observation.monitoring.priorObservationId).toBe(first.observation.id);
 expect(createResolver).toHaveBeenCalledTimes(1);
 expect(request).toHaveBeenCalledTimes(1);
 expect(await createMonitoringLedger(ledgerDir).readLedger()).toHaveLength(1);
 const stored=JSON.parse(await readFile(batchPath,"utf8"));
 expect(stored.observations.slice(1)).toEqual([first.observation,second.observation]);
 expect(stored.checks).toEqual([]);
});

function sequenceFixture({robotsStatus=200,robotsRules="User-agent: *\nDisallow:\n",advance=true,expiry=60000,startAt=now,sourceStatus=200,pageText=null}={}){
 let at=startAt;
 const robotsBody=Buffer.from(robotsRules);
 const page=Buffer.from(pageText??"<h1>Festive opening times 2026</h1><p>Normal opening hours apply.</p><p>The following exceptions apply:</p><p>25 December closed</p><p>1 January 2027 closed</p><h2>Explore the market</h2>");
 const request=jest.fn((options,callback)=>{
  const isRobots=options.path==="/robots.txt";
  const req=new EventEmitter();
  req.destroy=jest.fn();
  req.end=()=>{
   const response=new EventEmitter();
   Object.assign(response,{statusCode:isRobots?robotsStatus:sourceStatus,socket:{remoteAddress:"8.8.8.8"},headers:{"content-type":isRobots?"text/plain":"text/html"},complete:true,destroy:jest.fn()});
   callback(response);
   response.emit("data",isRobots?robotsBody:page);
   response.emit("end");
  };
  return req;
 });
 const terms={sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic fixture",reviewedAt:startAt-1000,expiresAt:startAt+expiry};
 const wait=jest.fn(async delay=>{if(advance)at+=delay;});
 const run=async()=>monitorSourceWithRobots({
  config,sourceId,batches:[JSON.parse(await readFile(batchPath,"utf8"))],report:{rows:[]},
  terms,robotsTerms:{...terms,url:new URL(url).origin+"/robots.txt",kind:"robots"},
  runId:"sequence-"+startAt,runStartedAt:startAt,clock:()=>at,wait,
  ...createMonitoringLedger(ledgerDir),
  appendEvidence:createTransactionalMonitoringAppend({transaction:createCanonicalMonitoringTransaction(root)}),
  createResolver:()=>({resolve4:async()=>["8.8.8.8"],cancel:()=>{}}),request
 });
 return {run,request,wait,robotsBody};
}
test("two-stage sequence charges both requests and persists sanitized robots outcome",async()=>{
 const {run,request,wait,robotsBody}=sequenceFixture();
 const result=await run();
 expect(result.observation.monitoring.retrieval).toBe("success");
 expect(wait).toHaveBeenCalledWith(config.budget.minHostSpacingSeconds*1000);
 expect(request.mock.calls.map(([options])=>options.path)).toEqual(["/robots.txt",new URL(url).pathname+new URL(url).search]);
 const rows=await createMonitoringLedger(ledgerDir).readLedger();
 expect(rows.map(row=>row.kind)).toEqual(["robots","source"]);
 expect(rows[1].at-rows[0].at).toBeGreaterThanOrEqual(config.budget.minHostSpacingSeconds*1000);
 const stored=JSON.parse(await readFile(batchPath,"utf8")).observations[1];
 expect(stored).toEqual(result.observation);
 expect(stored.monitoring.robotsCheck).toEqual({url:new URL(url).origin+"/robots.txt",checkedAt:now,kind:"http",status:200,reason:"robots-permitted",rawDigest:digest(robotsBody)});
 expect(stored.monitoring.robotsCheck).not.toHaveProperty("body");
 expect(stored.monitoring.accessEvidence.rawDigest).toBe(digest(robotsBody));
});
test.each([
 [404,"User-agent: *\nDisallow:\n","robots-review-unavailable"],
 [200,"User-agent: *\nDisallow: /\n","robots-disallowed"]
])("robots status %i without permission never requests source",async(robotsStatus,robotsRules,reason)=>{
 const {run,request,wait}=sequenceFixture({robotsStatus,robotsRules});
 const result=await run();
 expect(result.observation.monitoring.retrieval).toBe("access-refused");
 expect(result.observation.monitoring.robotsCheck).toMatchObject({status:robotsStatus,reason});
 expect(request).toHaveBeenCalledTimes(1);
 expect(wait).not.toHaveBeenCalled();
 expect(await createMonitoringLedger(ledgerDir).readLedger()).toHaveLength(1);
});
test("an early wake cannot bypass host spacing",async()=>{
 const {run,request}=sequenceFixture({advance:false});
 expect((await run()).observation.monitoring.retrieval).toBe("budget-deferred");
 expect(request).toHaveBeenCalledTimes(1);
});
test("approval expiry before the earliest source slot prevents waiting or another request",async()=>{
 const {run,request,wait}=sequenceFixture({expiry:1000});
 expect((await run()).observation.monitoring.retrieval).toBe("budget-deferred");
 expect(request).toHaveBeenCalledTimes(1);
 expect(wait).not.toHaveBeenCalled();
});

test("durable multi-run history distinguishes outages, recovery, stale years and substantive changes",async()=>{
 const originalPage="<h1>Festive opening times 2026</h1><p>Normal opening hours apply.</p><p>The following exceptions apply:</p><p>25 December closed</p><p>1 January 2027 closed</p><h2>Explore the market</h2>";
 const scenarios=[
  {options:{pageText:originalPage},retrieval:"success",content:"baseline-established",finding:null,failures:0},
  {options:{sourceStatus:503},retrieval:"server-error",content:"not-assessed",finding:null,failures:1},
  {options:{sourceStatus:503},retrieval:"server-error",content:"not-assessed",finding:"server-error",failures:2},
  {options:{pageText:originalPage+"<footer>Changed footer</footer>"},retrieval:"success",content:"unchanged",finding:"recovery",failures:0},
  {options:{pageText:originalPage.replace("2026","2025").replace("2027","2026")},retrieval:"success",content:"target-year-not-established",finding:"target-year-not-established",failures:0},
  {options:{pageText:"<h1>Unexpected layout</h1>"},retrieval:"success",content:"parser-uncertain",finding:"parser-uncertain",failures:0},
  {options:{sourceStatus:302},retrieval:"redirect",content:"not-assessed",finding:"redirect",failures:1},
  {options:{sourceStatus:404},retrieval:"not-found",content:"not-assessed",finding:"not-found",failures:1},
  {options:{sourceStatus:304},retrieval:"not-modified",content:"parser-uncertain",finding:"unusable-not-modified",failures:0},
  {options:{pageText:originalPage.replace("1 January 2027 closed","1 January 2027 open 10:00–16:00")},retrieval:"success",content:"changed",finding:"meaningful-change",failures:0}
 ];
 const initial=JSON.parse(await readFile(batchPath,"utf8"));
 const records=[];
 let baseline;
 for(const [i,scenario] of scenarios.entries()){
  // Each synthetic run is outside the rolling 24-hour budget of the prior run.
  const fixture=sequenceFixture({...scenario.options,startAt:now+i*86400000});
  const result=await fixture.run();
  const record=result.observation,m=record.monitoring;
  expect(m.retrieval).toBe(scenario.retrieval);
  expect(m.content).toBe(scenario.content);
  expect(m.review?.kind??null).toBe(scenario.finding);
  expect(m.state.consecutiveFailures).toBe(scenario.failures);
  expect(m.priorObservationId).toBe(records.at(-1)?.id??null);
  expect(m.editorialStatus).toBe("not-reviewed");
  if(i===0)baseline=m.state.baseline.digest;
  else if(i===scenarios.length-1)expect(m.state.baseline.digest).not.toBe(baseline);
  else expect(m.state.baseline.digest).toBe(baseline);
  expect(fixture.request).toHaveBeenCalledTimes(2);
  records.push(record);
  const stored=JSON.parse(await readFile(batchPath,"utf8"));
  expect(stored).toEqual({...initial,observations:[...initial.observations,...records]});
 }
 expect(new Set(records.map(r=>r.id)).size).toBe(scenarios.length);
 const rows=await createMonitoringLedger(ledgerDir).readLedger();
 expect(rows).toHaveLength(scenarios.length*2);
 expect(rows.filter(row=>row.kind==="robots")).toHaveLength(scenarios.length);
 expect(rows.filter(row=>row.kind==="source")).toHaveLength(scenarios.length);
});
