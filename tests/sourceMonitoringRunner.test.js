/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {newSharedMonitoringState,createSharedMonitoringLease} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {executeSharedMonitoringOperation} from "../scripts/evidence/sourceMonitoringSharedExecution.js";
import {executeSharedPublicationMonitoring,executeSharedPublicationMonitoringUnderLease} from "../scripts/evidence/sourceMonitoringSharedPublicationExecution.js";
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

function sharedFixture(){
 const {input}=fixture(),files=new Map();
 const sha=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const pack=(path,bytes)=>({type:"file",path,encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:sha(bytes)});
 for(const kind of ["lease","runs","reviews","requests","provider"]){
  const path="source-monitoring-state/"+kind+".json";
  files.set(path,pack(path,Buffer.from(JSON.stringify(newSharedMonitoringState(kind))+"\n")));
 }
 const read=kind=>JSON.parse(Buffer.from(files.get("source-monitoring-state/"+kind+".json").content,"base64"));
 let failedKind=null;
 const fetchImpl=jest.fn(async(url,opts)=>{
  const path=new URL(url).pathname.split("/contents/")[1];
  const old=files.get(path);
  if(opts.method==="GET")return new Response(JSON.stringify(old??{}),{status:old?200:404});
  const body=JSON.parse(opts.body);
  if(!old||old.sha!==body.sha||path.endsWith("/"+failedKind+".json"))return new Response("{}",{status:409});
  files.set(path,pack(path,Buffer.from(body.content,"base64")));
  return new Response("{}",{status:200});
 });
 const mail=jest.fn(async()=>new Response(JSON.stringify({id:"12345678-abcd-4321-abcd-123456789abc"}),{status:200}));
 const args={enabled:true,storage:{token:"synthetic-storage",fetchImpl,delay:async()=>{}},holder:"workflow:1",runId:"fixture",
  readContext:input.readContext,appendEvidence:input.appendEvidence,clock:input.clock,wait:input.wait,createResolver:input.createResolver,request:input.request,
  notificationsEnabled:true,email:{token:"synthetic-mail",sender:"sender@example.org",recipient:"owner@example.org",fetchImpl:mail}};
 return {args,read,mail,files,fail:kind=>{failedKind=kind;}};
}
test("shared operation exercises all five journals and suppresses duplicate source checks and email",async()=>{
 const f=sharedFixture();
 f.mail.mockImplementation(async()=>{
  expect(f.read("lease").journal.events.at(-1).type).toBe("acquire");
  return new Response(JSON.stringify({id:"12345678-abcd-4321-abcd-123456789abc"}),{status:200});
 });
 const first=await executeSharedMonitoringOperation(f.args);
 expect(first.run.outcomes).toHaveLength(2);
 expect(first.delivery.outcomes.map(o=>o.status)).toEqual(["accepted","accepted"]);
 expect(f.args.request).toHaveBeenCalledTimes(4);
 expect(f.mail).toHaveBeenCalledTimes(2);
 expect(f.read("requests").journal.state.rows).toHaveLength(4);
 expect(f.read("provider").journal.state.records).toHaveLength(2);
 expect(f.read("runs").journal.events.at(-1).type).toBe("run-finished");
 expect(f.read("lease").journal.events.at(-1).type).toBe("release");
 const second=await executeSharedMonitoringOperation({...f.args,holder:"workflow:2",runId:"next"});
 expect(second.run.outcomes).toEqual([]);
 expect(second.delivery.outcomes.map(o=>o.status)).toEqual(["already-accepted","already-accepted"]);
 expect(f.args.request).toHaveBeenCalledTimes(4);
 expect(f.mail).toHaveBeenCalledTimes(2);
});
test("shared reservation failure prevents HTTP and retains the whole-operation lock",async()=>{
 const f=sharedFixture();f.fail("requests");
 await expect(executeSharedMonitoringOperation(f.args)).rejects.toThrow();
 expect(f.args.request).not.toHaveBeenCalled();
 expect(f.mail).not.toHaveBeenCalled();
 expect(f.read("lease").journal.events.at(-1).type).toBe("acquire");
 await expect(executeSharedMonitoringOperation({...f.args,runId:"next",holder:"workflow:2"})).rejects.toThrow("already held");
});
test("missing provider state blocks even source retrieval; disabled operation is inert",async()=>{
 const f=sharedFixture();f.files.delete("source-monitoring-state/provider.json");
 expect(await executeSharedMonitoringOperation({...f.args,enabled:false})).toEqual({status:"disabled"});
 expect(f.read("lease").journal.events).toEqual([]);
 await expect(executeSharedMonitoringOperation(f.args)).rejects.toThrow("HTTP 404");
 expect(f.args.request).not.toHaveBeenCalled();
 expect(f.mail).not.toHaveBeenCalled();
});
test("canonical append without readback is not a successful run",async()=>{
 const f=sharedFixture();
 await expect(executeSharedMonitoringOperation({...f.args,appendEvidence:async()=>true})).rejects.toThrow("execution unconfirmed");
 expect(f.args.request).toHaveBeenCalledTimes(2);
 expect(f.mail).not.toHaveBeenCalled();
 expect(f.read("lease").journal.events.at(-1).type).toBe("acquire");
});

function protectedFixture(){
 const f=sharedFixture(),base="a".repeat(40),merged="b".repeat(40);
 let head=base,canonical=null,pending=null;
 const advance=jest.fn().mockResolvedValueOnce({status:"ready"}).mockResolvedValueOnce({status:"submitted"});
 const readContext=jest.fn(async commitSha=>({...await f.args.readContext(),commitSha}));
 const init=async()=>{canonical=(await f.args.readContext()).batches;pending=canonical;};
 const controls={advance,reader:{
  mainHead:async()=>head,
  snapshot:async commitSha=>({commitSha,files:canonical.map(batch=>({batch}))})
 },makeAdapter:()=>({
  read:async()=>({base:{commitSha:base},batches:pending}),
  append:async change=>{pending=change.batches;return true;}
 })};
 const execute=(overrides={})=>createSharedMonitoringLease({...f.args.storage,holder:f.args.holder,clock:f.args.clock}).withLease(({assertOwned})=>
  executeSharedPublicationMonitoringUnderLease({...f.args,controls,readContext,assertOwned,...overrides}));
 return {...f,controls,readContext,init,execute,publish:()=>{canonical=pending;head=merged;advance.mockResolvedValueOnce({status:"published"});}};
}
test("protected shared execution defers email until canonical publication is confirmed",async()=>{
 const f=protectedFixture();await f.init();
 const first=await f.execute();
 expect(first.status).toBe("submitted");
 expect(first.run.run.outcomes).toHaveLength(2);
 expect(f.args.request).toHaveBeenCalledTimes(4);
 expect(f.mail).not.toHaveBeenCalled();
 expect(f.read("provider").journal.state.records).toEqual([]);
 expect(f.read("lease").journal.events.at(-1).type).toBe("release");
 f.publish();
 const second=await f.execute({runId:"recovery"});
 expect(second.status).toBe("published");
 expect(second.delivery.outcomes.map(o=>o.status)).toEqual(["accepted","accepted"]);
 expect(f.args.request).toHaveBeenCalledTimes(4);
 expect(f.mail).toHaveBeenCalledTimes(2);
 expect(f.read("lease").journal.events.at(-1).type).toBe("release");
});
test("protected execution rejects stale context before source activity",async()=>{
 const f=protectedFixture();await f.init();
 await expect(f.execute({readContext:async()=>({commitSha:"b".repeat(40)})})).rejects.toThrow("Unconfirmed pinned monitoring context");
 expect(f.args.request).not.toHaveBeenCalled();
 expect(f.mail).not.toHaveBeenCalled();
 expect(f.read("lease").journal.events.at(-1).type).toBe("acquire");
});
test("protected entry point is inert unless explicitly enabled",async()=>{
 const fetchImpl=jest.fn();
 expect(await executeSharedPublicationMonitoring({storage:{fetchImpl}})).toEqual({status:"disabled"});
 expect(fetchImpl).not.toHaveBeenCalled();
});
test("publication recovery cannot proceed with an unresolved run",async()=>{
 const f=protectedFixture();await f.init();
 await expect(executeSharedMonitoringOperation({...f.args,appendEvidence:async()=>false})).rejects.toThrow("execution unconfirmed");
 const assertOwned=jest.fn(async()=>{});
 await expect(executeSharedPublicationMonitoringUnderLease({...f.args,controls:f.controls,readContext:f.readContext,assertOwned})).rejects.toThrow("Prior monitoring run unresolved");
 expect(f.controls.advance).not.toHaveBeenCalled();
 expect(f.mail).not.toHaveBeenCalled();
});
