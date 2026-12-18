/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {advanceMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
import {advanceMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {planMonitoringPendingRebase,inspectMonitoringPendingRebase,recoverMonitoringPendingBase} from "../scripts/evidence/sourceMonitoringPendingRebase.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const {sourceId,anchorObservationId}=config.sources.find(s=>s.mode==="scheduled-candidate");
const anchor={id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
const baseCommit="a".repeat(40),mainCommit="b".repeat(40),path="docs/research/evidence/2027/published-verification/fixture.json";
const batch={schemaVersion:1,year:2027,observations:[anchor],checks:[]};
const amendment=prepareMonitoringEvidence({config,batches:[batch],report:{rows:[]},sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00Z",result:{kind:"http",status:404}});
const observation=amendment.observation;
const holder="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc";
const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
const clone=v=>JSON.parse(JSON.stringify(v));
const sha=v=>createHash("sha1").update(JSON.stringify(v)).digest("hex");
function fixture(){
 const states=Object.fromEntries(kinds.map(kind=>[kind,newSharedMonitoringState(kind)]));
 states.lease.journal=advanceMonitoringLeaseState(states.lease.journal,{type:"acquire",holder,leaseId,at:1000});
 states.pending.journal=advanceMonitoringPendingState(states.pending.journal,{type:"append",baseCommit,record:{path,observation}});
 const previous={commitSha:baseCommit,files:[{path,batch}]};
 const current={commitSha:mainCommit,files:[{path,batch:{...batch,checks:[{fixture:"unchanged by rebase"}]}}]};
 const read=async kind=>({state:clone(states[kind]),blobSha:sha(states[kind])});
 const advance=jest.fn(async(kind,change)=>{
  if(kind!=="pending"||change.expectedBlobSha!==sha(states[kind])||change.expectedRevision!==states[kind].journal.revision)throw Error("Unexpected mutation");
  states[kind].journal=advanceMonitoringPendingState(states[kind].journal,change.event);return read(kind);
 });
 const makeStore=({kind})=>({read:()=>read(kind),advance:change=>advance(kind,change)});
 const reader={mainHead:jest.fn(async()=>mainCommit),snapshot:jest.fn(async commit=>clone(commit===baseCommit?previous:current))};
 const isAncestor=jest.fn(async()=>true),verify=jest.fn(async()=>({holder,leaseId,conclusion:"failure"}));
 const options={enabled:true,storage:{token:"fixture"},makeStore,makeReader:()=>reader,makeInspector:()=>({isAncestor}),makeVerifier:()=>verify};
 const plan=()=>planMonitoringPendingRebase({state:states.pending.journal,previous,current,publicationJournal:states.publication.journal});
 const approve=async()=>{
  const report=await inspectMonitoringPendingRebase(options);
  return {exclusiveRecoveryConfirmed:true,evidenceRef:"review/rebase",evidenceDigest:"c".repeat(64),snapshotDigest:report.snapshotDigest,planDigest:report.plan.planDigest};
 };
 return {states,previous,current,advance,reader,isAncestor,verify,options,plan,approve};
}
test("reviewed pending rebase preserves every observation and the held lease",async()=>{
 const f=fixture(),approval=await f.approve(),before=JSON.stringify(f.states.pending.journal.records);
 const result=await recoverMonitoringPendingBase({...f.options,approval});
 expect(result).toMatchObject({status:"rebased",fromBaseCommit:baseCommit,toBaseCommit:mainCommit,observationIds:[observation.id],leaseReleased:false});
 expect(JSON.stringify(f.states.pending.journal.records)).toBe(before);
 expect(f.states.pending.journal.baseCommit).toBe(mainCommit);
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["pending"]);
 expect(f.advance.mock.calls[0][1].event.evidenceDigest).toBe(result.evidenceDigest);
});
test("rejects already published observations and missing canonical anchors",()=>{
 const f=fixture();
 f.current.files[0].batch=amendment.batches[0];
 expect(()=>f.plan()).toThrow();
 f.current.files[0].batch={...batch,observations:[]};
 expect(()=>f.plan()).toThrow();
});
test("active publication must be separately reconciled",()=>{
 const f=fixture();
 f.states.publication.journal=advanceMonitoringPublicationJournal(f.states.publication.journal,{type:"prepared",at:1000,baseCommit,headCommit:"d".repeat(40),proposalDigest:"e".repeat(64),observationIds:[observation.id]});
 expect(()=>f.plan()).toThrow("Publication must be separately reconciled");
 expect(f.advance).not.toHaveBeenCalled();
});
test("unrelated main or stale review approval cannot change pending records",async()=>{
 const f=fixture(),approval=await f.approve();
 f.isAncestor.mockResolvedValueOnce(false);
 await expect(recoverMonitoringPendingBase({...f.options,approval})).rejects.toThrow("confirmed ancestor");
 await expect(recoverMonitoringPendingBase({...f.options,approval:{...approval,planDigest:"f".repeat(64)}})).rejects.toThrow("rebase is stale");
 expect(f.advance).not.toHaveBeenCalled();
});
test("worker termination verification and main stability are mandatory",async()=>{
 const f=fixture(),approval=await f.approve();
 f.verify.mockRejectedValueOnce(Error("Worker active"));
 await expect(recoverMonitoringPendingBase({...f.options,approval})).rejects.toThrow("Worker active");
 f.reader.mainHead.mockResolvedValueOnce(mainCommit).mockResolvedValueOnce("f".repeat(40));
 await expect(recoverMonitoringPendingBase({...f.options,approval})).rejects.toThrow("Main advanced");
 expect(f.advance).not.toHaveBeenCalled();
});
