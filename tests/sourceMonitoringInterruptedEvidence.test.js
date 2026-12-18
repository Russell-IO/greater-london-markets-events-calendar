/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {appendMonitoringRunCheckpoint} from "../scripts/evidence/sourceMonitoringRunJournal.js";
import {advanceMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
import {monitoringRequestState} from "../scripts/evidence/sourceMonitoringLedger.js";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {inspectInterruptedMonitoringEvidence} from "../scripts/evidence/sourceMonitoringInterruptedEvidence.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const {sourceId,anchorObservationId}=config.sources[0];
const anchor={id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
const baseCommit="a".repeat(40),mainCommit="b".repeat(40),path="docs/research/evidence/2027/published-verification/fixture.json";
const now=Date.parse("2026-12-23T12:00:00Z"),runId="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc";
const initial=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
const amendment=prepareMonitoringEvidence({config,batches:initial,report:{rows:[]},sourceId,targetYear:2027,consultedAt:new Date(now+1000).toISOString(),result:{kind:"http",status:404}});
const observation=amendment.observation;
const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
function fixture({checkpoint=true,buffer=true,published=false}={}){
 const states=Object.fromEntries(kinds.map(kind=>[kind,newSharedMonitoringState(kind)]));
 states.lease.journal=advanceMonitoringLeaseState(states.lease.journal,{type:"acquire",holder:runId,leaseId,at:now});
 let journal=appendMonitoringRunCheckpoint(states.runs.journal,{type:"run-started",runId,at:now,decisions:[{sourceId,dueAt:now,lastReservationAt:null,reason:"selected"}]});
 journal=appendMonitoringRunCheckpoint(journal,{type:"source-started",runId,sourceId,at:now});
 if(checkpoint)journal=appendMonitoringRunCheckpoint(journal,{type:"source-finished",runId,sourceId,at:now+2000,status:"recorded",observationId:observation.id,retrieval:observation.monitoring.retrieval,content:observation.monitoring.content});
 states.runs.journal=journal;
 states.requests.journal={revision:1,state:monitoringRequestState([{runId,reservationId:runId+":0",at:now+500,hostname:new URL(sourceId.slice(7)).hostname,sourceId,kind:"source"}])};
 if(buffer)states.pending.journal=advanceMonitoringPendingState(states.pending.journal,{type:"append",baseCommit,record:{path,observation}});
 const advance=jest.fn();
 const makeStore=jest.fn(({kind})=>({advance,read:async()=>({state:JSON.parse(JSON.stringify(states[kind])),blobSha:createHash("sha1").update(JSON.stringify(states[kind])).digest("hex")})}));
 const reader={mainHead:jest.fn(async()=>mainCommit),snapshot:jest.fn(async commitSha=>JSON.parse(JSON.stringify({commitSha,files:[{path,batch:commitSha===mainCommit&&published?amendment.batches[0]:initial[0]}]})))};
 const makeReader=jest.fn(()=>reader);
 return {states,advance,makeStore,reader,makeReader,inspect:overrides=>inspectInterruptedMonitoringEvidence({enabled:true,storage:{token:"fixture"},makeStore,makeReader,...overrides})};
}
test("disabled evidence inspection is inert",async()=>{
 const f=fixture();expect(await f.inspect({enabled:false})).toEqual({status:"disabled"});
 expect(f.makeStore).not.toHaveBeenCalled();expect(f.makeReader).not.toHaveBeenCalled();
});
test.each([{buffer:true,published:false,status:"pending"},{buffer:false,published:true,status:"canonical"},{buffer:true,published:true,status:"canonical"},{buffer:false,published:false,status:"unconfirmed"}])("distinguishes preserved and missing outcomes %p",async({status,...options})=>{
 const f=fixture(options),result=await f.inspect();
 expect(result.outcomes).toEqual([{sourceId,observationId:observation.id,status}]);
 expect(result.chargedRequests).toHaveLength(1);expect(result.recoveryAuthorized).toBe(false);
 expect(result.evidenceDigest).toMatch(/^[a-f0-9]{64}$/);expect(f.advance).not.toHaveBeenCalled();
});
test("does not fabricate a completion for an uncheckpointed pending observation",async()=>{
 const f=fixture({checkpoint:false}),result=await f.inspect();
 expect(result.activeSource).toBe(sourceId);expect(result.outcomes).toEqual([]);
 expect(result.uncheckpointedPending).toEqual([{observationId:observation.id,sourceId,presentOnMain:false}]);
 expect(f.advance).not.toHaveBeenCalled();
});
test("rejects a moving main instead of approving recovery",async()=>{
 const f=fixture();f.reader.mainHead.mockResolvedValueOnce(mainCommit).mockResolvedValueOnce("c".repeat(40));
 await expect(f.inspect()).rejects.toThrow("Main advanced");
 expect(f.advance).not.toHaveBeenCalled();
});

// Both APIs return parsed JSON. A matching observation in a different
// canonical batch is still a real conflict, not a harmless replay.
test("rejects matching observation identity in a different canonical file",async()=>{
 const f=fixture({published:true});
 const original=f.reader.snapshot.getMockImplementation();
 f.reader.snapshot.mockImplementation(async commit=>{
  const result=await original(commit);
  if(commit===mainCommit)result.files[0].path=path.replace("fixture.json","other.json");
  return result;
 });
 await expect(f.inspect()).rejects.toThrow("Pending evidence conflicts with canonical observation");
 expect(f.advance).not.toHaveBeenCalled();
});
