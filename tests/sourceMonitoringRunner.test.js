/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {EventEmitter} from "node:events";
import {initializeMonitoringRunJournal,createMonitoringRunJournal,replayMonitoringRunJournal} from "../scripts/evidence/sourceMonitoringRunJournal.js";
import {executeMonitoringRun} from "../scripts/evidence/sourceMonitoringRunner.js";
import {createMonitoringLedger,initializeMonitoringLedger} from "../scripts/evidence/sourceMonitoringLedger.js";
import {createCanonicalMonitoringTransaction} from "../scripts/evidence/sourceMonitoringCanonicalTransaction.js";
import {createTransactionalMonitoringAppend} from "../scripts/evidence/sourceMonitoringTransactionalAppend.js";

const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true,sources:original.sources.slice(0,2)};
const start=Date.parse("2026-12-23T12:00:00Z");
const reviews=config.sources.map(({sourceId})=>{
 const url=sourceId.slice(7);
 const terms={sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic terms",reviewedAt:start-1000,expiresAt:start+60000};
 return {sourceId,layoutValidated:true,layoutReviewRef:"synthetic layout",terms,robotsTerms:{...terms,url:new URL(url).origin+"/robots.txt",kind:"robots"}};
});
let root,ledgerDir,batchPath;
beforeEach(async()=>{
 root=await mkdtemp(join(tmpdir(),"monitor-runner-"));
 ledgerDir=join(root,"ledger");
 await initializeMonitoringLedger(ledgerDir);
 const folder=join(root,"docs/research/evidence/2027/published-verification");
 await mkdir(folder,{recursive:true});
 batchPath=join(folder,"fixture.json");
 const observations=config.sources.map(({sourceId,anchorObservationId})=>({id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"}));
 await writeFile(batchPath,JSON.stringify({schemaVersion:1,year:2027,observations,checks:[]}));
});
afterEach(async()=>rm(root,{recursive:true,force:true}));
function fixture(){
 let now=start,locked=false;
 const checkpoints=[];
 const readContext=jest.fn(async()=>({config,sourceReviews:reviews,batches:[JSON.parse(await readFile(batchPath,"utf8"))],report:{rows:[]}}));
 const request=jest.fn((options,callback)=>{
  const req=new EventEmitter();req.destroy=jest.fn();
  req.end=()=>{
   const robots=options.path==="/robots.txt";
   const response=new EventEmitter();
   Object.assign(response,{statusCode:200,socket:{remoteAddress:"8.8.8.8"},headers:{"content-type":robots?"text/plain":"text/html"},complete:true,destroy:jest.fn()});
   callback(response);
   response.emit("data",Buffer.from(robots?"User-agent: *\nDisallow:\n":"<h1>Synthetic unexpected layout</h1>"));
   response.emit("end");
  };
  return req;
 });
 const recordCheckpoint=jest.fn(async event=>{
  if(event.type==="run-started"&&checkpoints.some(e=>e.runId===event.runId&&e.type==="run-started"))return false;
  checkpoints.push(event);return true;
 });
 return {checkpoints,input:{runId:"fixture",readContext,recordCheckpoint,clock:()=>now,wait:async delay=>{now+=delay;},
  withRunLease:async work=>{if(locked)throw Error("Run locked");locked=true;try{return await work();}finally{locked=false;}},
  ...createMonitoringLedger(ledgerDir),appendEvidence:createTransactionalMonitoringAppend({transaction:createCanonicalMonitoringTransaction(root)}),
  request,createResolver:()=>({resolve4:async()=>["8.8.8.8"],cancel:()=>{}})}};
}
test("runs selected sources in sequence with fresh canonical history and durable reservations",async()=>{
 const {input,checkpoints}=fixture();
 const result=await executeMonitoringRun(input);
 expect(result.outcomes).toHaveLength(2);
 expect(result.outcomes.every(o=>o.status==="recorded"&&o.content==="parser-uncertain")).toBe(true);
 expect(input.request).toHaveBeenCalledTimes(4);
 const rows=await input.readLedger();
 expect(rows.map(r=>r.kind)).toEqual(["robots","source","robots","source"]);
 expect(rows[0].sourceId).toBe(rows[1].sourceId);
 expect(rows[2].sourceId).not.toBe(rows[0].sourceId);
 expect(checkpoints.map(c=>c.type)).toEqual(["run-started","source-started","source-finished","source-started","source-finished","run-finished"]);
 const stored=JSON.parse(await readFile(batchPath,"utf8"));
 expect(stored.observations.slice(2).map(o=>o.id)).toEqual(result.outcomes.map(o=>o.observationId));
 expect(stored.checks).toEqual([]);
 await expect(executeMonitoringRun(input)).rejects.toThrow("checkpoint not confirmed");
 expect(input.request).toHaveBeenCalledTimes(4);
});
test("disabled config and unconfirmed start checkpoint never request",async()=>{
 const {input}=fixture();
 const readContext=input.readContext;
 input.readContext=async()=>({...await readContext(),config:{...config,enabled:false}});
 expect((await executeMonitoringRun(input)).outcomes).toEqual([]);
 expect(input.request).not.toHaveBeenCalled();
 input.readContext=readContext;
 input.recordCheckpoint=async()=>false;
 await expect(executeMonitoringRun(input)).rejects.toThrow("checkpoint not confirmed");
 expect(input.request).not.toHaveBeenCalled();
});
test("fresh configuration may withdraw permission between source sequences",async()=>{
 const {input,checkpoints}=fixture();
 const read=input.readContext;
 input.readContext=async()=>({...await read(),config:{...config,enabled:!checkpoints.some(c=>c.type==="source-finished")}});
 const result=await executeMonitoringRun(input);
 expect(result.outcomes.map(o=>o.status)).toEqual(["recorded","skipped"]);
 expect(result.outcomes[1].reason).toBe("disabled");
 expect(input.request).toHaveBeenCalledTimes(2);
});
test("ambiguous evidence append stops the run and retains charged attempts",async()=>{
 const {input,checkpoints}=fixture();
 input.appendEvidence=async()=>false;
 await expect(executeMonitoringRun(input)).rejects.toThrow("execution unconfirmed");
 expect(input.request).toHaveBeenCalledTimes(2);
 expect(await input.readLedger()).toHaveLength(2);
 expect(checkpoints.at(-1)).toMatchObject({type:"run-failed",reason:"source-execution-unconfirmed"});
 expect(JSON.parse(await readFile(batchPath,"utf8")).observations).toHaveLength(2);
});
test("unconfirmed source intent prevents all network activity",async()=>{
 const {input}=fixture();
 input.recordCheckpoint=async event=>event.type==="run-started";
 await expect(executeMonitoringRun(input)).rejects.toThrow("checkpoint not confirmed");
 expect(input.request).not.toHaveBeenCalled();
});

test("actual durable run journal prevents duplicate run after successful execution",async()=>{
 const {input}=fixture();
 const path=join(root,"runs.json");
 await initializeMonitoringRunJournal(path);
 const journal=createMonitoringRunJournal(path);
 const result=await executeMonitoringRun({...input,...journal});
 const restarted=createMonitoringRunJournal(path);
 const state=replayMonitoringRunJournal(await restarted.read())[0];
 expect(state.status).toBe("finished");
 expect(state.outcomes.map(o=>o.observationId)).toEqual(result.outcomes.map(o=>o.observationId));
 await expect(executeMonitoringRun({...input,...restarted})).rejects.toThrow("already started");
 expect(input.request).toHaveBeenCalledTimes(4);
});
test("actual journal blocks new run after unconfirmed evidence until reconciliation",async()=>{
 const {input}=fixture();
 const path=join(root,"runs.json");
 await initializeMonitoringRunJournal(path);
 const journal=createMonitoringRunJournal(path);
 await expect(executeMonitoringRun({...input,...journal,appendEvidence:async()=>false})).rejects.toThrow("execution unconfirmed");
 const restarted=createMonitoringRunJournal(path);
 expect(replayMonitoringRunJournal(await restarted.read())[0].status).toBe("failed");
 await expect(executeMonitoringRun({...input,...restarted,runId:"next"})).rejects.toThrow("Unresolved");
 expect(input.request).toHaveBeenCalledTimes(2);
 expect(await input.readLedger()).toHaveLength(2);
});
