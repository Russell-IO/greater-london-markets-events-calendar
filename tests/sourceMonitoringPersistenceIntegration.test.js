/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {EventEmitter} from "node:events";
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
