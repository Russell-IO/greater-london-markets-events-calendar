/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {advanceMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
import {advanceMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {inspectAbandonedMonitoringPublication,recoverAbandonedMonitoringPublication,inspectLostMonitoringSubmission,recoverLostMonitoringSubmission} from "../scripts/evidence/sourceMonitoringPublicationAbandonment.js";
import {verifyMonitoringEvidenceProposal} from "../scripts/evidence/sourceMonitoringPublication.js";
import {replayMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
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
  if(!["pending","publication"].includes(kind)||change.expectedBlobSha!==sha(states[kind])||change.expectedRevision!==states[kind].journal.revision)throw Error("Unexpected mutation");
  states[kind].journal=(kind==="pending"?advanceMonitoringPendingState:advanceMonitoringPublicationJournal)(states[kind].journal,change.event);return read(kind);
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

function abandonedFixture({unsubmitted=false}={}){
 const f=fixture(),headCommit="d".repeat(40),candidate={commitSha:headCommit,files:[{path,batch:amendment.batches[0]}]};
 const proof=verifyMonitoringEvidenceProposal({base:f.previous,candidate,changedPaths:[path]});
 const journal=advanceMonitoringPublicationJournal(f.states.publication.journal,{type:"prepared",at:1000,baseCommit,headCommit,proposalDigest:proof.proposalDigest,observationIds:proof.observationIds});
 f.states.publication.journal=unsubmitted?journal:advanceMonitoringPublicationJournal(journal,{type:"submitted",at:1001,proposalDigest:proof.proposalDigest,prNumber:42});
 f.reader.snapshot.mockImplementation(async commit=>clone(commit===headCommit?candidate:commit===baseCommit?f.previous:f.current));
 f.reader.changedPaths=jest.fn(async()=>[path]);
 const inspectAbandoned=jest.fn(async()=>({prNumber:42,headCommit,closedAt:"2026-12-23T12:00:00Z"}));
 const inspectUnsubmitted=jest.fn(async()=>({prNumber:null,headCommit,closedAt:null}));
 const options={...f.options,makeInspector:()=>({isAncestor:f.isAncestor,inspectAbandoned,inspectUnsubmitted}),clock:()=>2000};
 const approve=async()=>{
  const report=await inspectAbandonedMonitoringPublication(options);
  return {exclusiveRecoveryConfirmed:true,evidenceRef:"review/abandoned",evidenceDigest:"c".repeat(64),snapshotDigest:report.snapshotDigest,planDigest:report.plan.planDigest};
 };
 return {...f,options,approve,inspectAbandoned,inspectUnsubmitted,proof};
}
test("abandoned proposal retains history and pending records through separately approved hold and reconciliation",async()=>{
 const f=abandonedFixture(),pending=JSON.stringify(f.states.pending),approval=await f.approve();
 expect((await recoverAbandonedMonitoringPublication({...f.options,approval})).status).toBe("held");
 await expect(recoverAbandonedMonitoringPublication({...f.options,approval})).rejects.toThrow("abandonment is stale");
 expect((await recoverAbandonedMonitoringPublication({...f.options,approval:await f.approve()})).status).toBe("reconciled");
 expect(JSON.stringify(f.states.pending)).toBe(pending);
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["publication","publication"]);
 expect(replayMonitoringPublicationJournal(f.states.publication.journal)[0]).toMatchObject({status:"reconciled",prNumber:42,proposalDigest:f.proof.proposalDigest});
 expect(f.states.publication.journal.events.map(e=>e.type)).toEqual(["prepared","submitted","held","reconciled"]);
 expect((await recoverMonitoringPendingBase({...f.options,approval:await (async()=>{
  const report=await inspectMonitoringPendingRebase(f.options);
  return {exclusiveRecoveryConfirmed:true,evidenceRef:"review/rebase",evidenceDigest:"c".repeat(64),snapshotDigest:report.snapshotDigest,planDigest:report.plan.planDigest};
 })()})).status).toBe("rebased");
});
test("cannot abandon when the PR is open, ambiguous or already merged",async()=>{
 const f=abandonedFixture();f.inspectAbandoned.mockRejectedValue(Error("Publication PR not confirmed abandoned"));
 await expect(inspectAbandonedMonitoringPublication(f.options)).rejects.toThrow("not confirmed abandoned");
 expect(f.advance).not.toHaveBeenCalled();
});
test("cannot abandon when observations are already canonical",async()=>{
 const f=abandonedFixture();f.current.files[0].batch=amendment.batches[0];
 await expect(inspectAbandonedMonitoringPublication(f.options)).rejects.toThrow();
 expect(f.advance).not.toHaveBeenCalled();
});
test("stale proof or active worker blocks abandonment",async()=>{
 const f=abandonedFixture(),approval=await f.approve();
 await expect(recoverAbandonedMonitoringPublication({...f.options,approval:{...approval,planDigest:"f".repeat(64)}})).rejects.toThrow("abandonment is stale");
 f.verify.mockRejectedValueOnce(Error("Worker active"));
 await expect(recoverAbandonedMonitoringPublication({...f.options,approval})).rejects.toThrow("Worker active");
 expect(f.advance).not.toHaveBeenCalled();
});

test("unsubmitted stale proposal follows the existing hold and reconciliation path",async()=>{
 const f=abandonedFixture({unsubmitted:true}),pending=JSON.stringify(f.states.pending);
 const report=await inspectAbandonedMonitoringPublication(f.options);
 expect(report.plan).toMatchObject({proposalStatus:"prepared",prNumber:null,closedAt:null});
 expect((await recoverAbandonedMonitoringPublication({...f.options,approval:await f.approve()})).status).toBe("held");
 expect((await recoverAbandonedMonitoringPublication({...f.options,approval:await f.approve()})).status).toBe("reconciled");
 expect(f.states.publication.journal.events.map(e=>e.type)).toEqual(["prepared","held","reconciled"]);
 expect(JSON.stringify(f.states.pending)).toBe(pending);
 expect(f.inspectAbandoned).not.toHaveBeenCalled();
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["publication","publication"]);
});
test("unconfirmed submission history cannot authorize abandonment",async()=>{
 const f=abandonedFixture({unsubmitted:true});
 f.inspectUnsubmitted.mockRejectedValue(Error("Unsubmitted proposal has a PR or ambiguous history"));
 await expect(inspectAbandonedMonitoringPublication(f.options)).rejects.toThrow("ambiguous history");
 expect(f.advance).not.toHaveBeenCalled();
});
test("PR discovered after review prevents abandonment",async()=>{
 const f=abandonedFixture({unsubmitted:true}),approval=await f.approve();
 f.inspectUnsubmitted.mockRejectedValue(Error("Unsubmitted proposal has a PR or ambiguous history"));
 await expect(recoverAbandonedMonitoringPublication({...f.options,approval})).rejects.toThrow("ambiguous history");
 expect(f.advance).not.toHaveBeenCalled();
});

function lostSubmissionFixture(){
 const f=abandonedFixture({unsubmitted:true});
 const headCommit="d".repeat(40);
 const inspectExistingSubmission=jest.fn(async()=>({prNumber:42,headCommit,state:"open",merged:false,mergeCommit:null}));
 const options={...f.options,makeInspector:()=>({isAncestor:f.isAncestor,inspectAbandoned:f.inspectAbandoned,inspectUnsubmitted:f.inspectUnsubmitted,inspectExistingSubmission})};
 const approve=async()=>{
  const report=await inspectLostMonitoringSubmission(options);
  return {exclusiveRecoveryConfirmed:true,evidenceRef:"review/submission",evidenceDigest:"c".repeat(64),snapshotDigest:report.snapshotDigest,planDigest:report.plan.planDigest};
 };
 return {...f,options,approve,inspectExistingSubmission};
}
test("lost submission recovery records only exact existing PR identity and approval proof",async()=>{
 const f=lostSubmissionFixture(),pending=JSON.stringify(f.states.pending),lease=JSON.stringify(f.states.lease);
 const result=await recoverLostMonitoringSubmission({...f.options,approval:await f.approve()});
 expect(result).toMatchObject({status:"submitted",prNumber:42,proposalDigest:f.proof.proposalDigest,leaseReleased:false});
 expect(replayMonitoringPublicationJournal(f.states.publication.journal)[0]).toMatchObject({status:"submitted",prNumber:42,submissionRecoveryDigest:result.evidenceDigest});
 expect(JSON.stringify(f.states.pending)).toBe(pending);
 expect(JSON.stringify(f.states.lease)).toBe(lease);
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["publication"]);
});
test("even an already merged PR is only recorded as submitted, not published",async()=>{
 const f=lostSubmissionFixture();
 f.inspectExistingSubmission.mockResolvedValue({prNumber:42,headCommit:"d".repeat(40),state:"closed",merged:true,mergeCommit:"e".repeat(40)});
 expect((await recoverLostMonitoringSubmission({...f.options,approval:await f.approve()})).status).toBe("submitted");
 expect(replayMonitoringPublicationJournal(f.states.publication.journal)[0].status).toBe("submitted");
});
test("changed or ambiguous PR identity prevents lost submission checkpoint",async()=>{
 const f=lostSubmissionFixture(),approval=await f.approve();
 f.inspectExistingSubmission.mockResolvedValue({prNumber:43,headCommit:"d".repeat(40),state:"open",merged:false,mergeCommit:null});
 await expect(recoverLostMonitoringSubmission({...f.options,approval})).rejects.toThrow("stale");
 f.inspectExistingSubmission.mockRejectedValue(Error("Existing submission missing or ambiguous"));
 await expect(inspectLostMonitoringSubmission(f.options)).rejects.toThrow("ambiguous");
 expect(f.advance).not.toHaveBeenCalled();
});
