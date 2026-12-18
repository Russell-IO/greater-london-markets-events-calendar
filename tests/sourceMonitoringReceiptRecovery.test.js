/** @jest-environment node */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {advanceMonitoringLeaseState} from "../scripts/evidence/sourceMonitoringLeaseState.js";
import {advanceMonitoringReviewState,replayMonitoringReviewState} from "../scripts/evidence/sourceMonitoringReviewState.js";
import {transitionMonitoringProviderState} from "../scripts/evidence/sourceMonitoringProviderJournal.js";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {deliverMonitoringReviews} from "../scripts/evidence/sourceMonitoringNotifications.js";
import {monitoringResendRequest} from "../scripts/evidence/sourceMonitoringResend.js";
import {inspectMonitoringRecovery} from "../scripts/evidence/sourceMonitoringRecoveryReport.js";
import {reconcileConfirmedMonitoringReceipt,reconcileMissingMonitoringReceipt} from "../scripts/evidence/sourceMonitoringReceiptRecovery.js";

const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const {sourceId,anchorObservationId}=config.sources.find(s=>s.mode==="scheduled-candidate");
const anchor={id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
const batches=prepareMonitoringEvidence({config,batches:[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}],report:{rows:[]},sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00Z",result:{kind:"http",status:404}}).batches;
const holder="github:123:1",leaseId="12345678-abcd-4321-abcd-123456789abc",providerId="abcd1234-abcd-4321-abcd-123456789abc";
const now=Date.parse("2026-12-26T12:00:00Z"),commit="a".repeat(40),email={token:"fixture",sender:"fixture@example.org",recipient:"review@example.org"};
const kinds=["lease","pending","provider","publication","requests","reviews","runs"];
const sha=v=>createHash("sha1").update(JSON.stringify(v)).digest("hex");

async function fixture({receipt=true}={}){
 const states=Object.fromEntries(kinds.map(k=>[k,newSharedMonitoringState(k)]));
 states.lease.journal=advanceMonitoringLeaseState(states.lease.journal,{type:"acquire",holder,leaseId,at:now});
 const send=jest.fn(async payload=>{
  const {fingerprint}=monitoringResendRequest({...email,...payload});
  const record={key:payload.key,fingerprint,firstAttemptAt:now};
  let state=transitionMonitoringProviderState(states.provider.journal.state,"reserve",record).state;
  if(receipt)state=transitionMonitoringProviderState(state,"accept",{...record,providerId}).state;
  states.provider.journal={revision:receipt?2:1,state};
  throw Error("Synthetic lost acceptance checkpoint");
 });
 const localStore={read:async()=>states.reviews.journal,advance:async({expectedRevision,event})=>{
  if(states.reviews.journal.revision!==expectedRevision)return false;
  states.reviews.journal=advanceMonitoringReviewState(states.reviews.journal,event);return true;
 }};
 await deliverMonitoringReviews({enabled:true,batches,store:localStore,send,clock:()=>now});
 const reviewId=replayMonitoringReviewState(states.reviews.journal)[0].reviewId;
 const read=async kind=>({state:JSON.parse(JSON.stringify(states[kind])),blobSha:sha(states[kind])});
 const advance=jest.fn(async(kind,change)=>{
  if(!["reviews","provider"].includes(kind)||change.expectedBlobSha!==sha(states[kind])||change.expectedRevision!==states[kind].journal.revision)throw Error("Unexpected mutation");
  if(kind==="provider")states[kind].journal={revision:states[kind].journal.revision+1,state:transitionMonitoringProviderState(states[kind].journal.state,change.event.type,change.event.input).state};
  else states[kind].journal=advanceMonitoringReviewState(states[kind].journal,change.event);
  return read(kind);
 });
 const makeStore=({kind})=>({read:()=>read(kind),advance:change=>advance(kind,change)});
 const verify=jest.fn(async()=>({holder,leaseId,conclusion:"failure",completedAt:new Date(now+500).toISOString()}));
 const reader={mainHead:jest.fn(async()=>commit),snapshot:jest.fn(async commitSha=>({commitSha,files:batches.map(batch=>({batch}))}))};
 const storage={token:"fixture"},options={enabled:true,storage,makeStore,makeVerifier:()=>verify,makeReader:()=>reader,email,clock:()=>now+1000};
 const inspect=()=>inspectMonitoringRecovery({enabled:true,storage,makeStore});
 const approve=async()=>({exclusiveRecoveryConfirmed:true,evidenceRef:"review/receipt",evidenceDigest:"b".repeat(64),snapshotDigest:(await inspect()).snapshotDigest,mainCommit:commit,reviewId});
 return {states,advance,verify,reader,options,inspect,approve,send,reviewId,localStore};
}
test("durable receipt reconciliation updates only review journal and never resends",async()=>{
 const f=await fixture(),approval=await f.approve(),providerBefore=JSON.stringify(f.states.provider);
 const result=await reconcileConfirmedMonitoringReceipt({...f.options,approval});
 expect(result).toMatchObject({status:"reconciled",reviewId:f.reviewId,leaseReleased:false});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["reviews"]);
 expect(JSON.stringify(f.states.provider)).toBe(providerBefore);
 expect((await f.inspect()).reasons).toEqual(["lease-held"]);
 expect((await deliverMonitoringReviews({enabled:true,batches,store:f.localStore,send:f.send,clock:()=>now+2000})).outcomes[0].status).toBe("already-accepted");
 expect(f.send).toHaveBeenCalledTimes(1);
 expect(JSON.stringify(result)).not.toContain(providerId);
});
test("missing provider receipt and changed email identity remain blocked",async()=>{
 const missing=await fixture({receipt:false});
 await expect(reconcileConfirmedMonitoringReceipt({...missing.options,approval:await missing.approve()})).rejects.toThrow("durable ambiguous receipt required");
 expect(missing.advance).not.toHaveBeenCalled();
 const f=await fixture();
 await expect(reconcileConfirmedMonitoringReceipt({...f.options,email:{...email,recipient:"other@example.org"},approval:await f.approve()})).rejects.toThrow("fingerprint mismatch");
 expect(f.advance).not.toHaveBeenCalled();
});
test("disabled recovery, stale review snapshot and active worker cannot mutate",async()=>{
 const f=await fixture(),approval=await f.approve();
 expect(await reconcileConfirmedMonitoringReceipt({enabled:false})).toEqual({status:"disabled"});
 await expect(reconcileConfirmedMonitoringReceipt({...f.options,approval:{...approval,snapshotDigest:"c".repeat(64)}})).rejects.toThrow("snapshot is stale");
 f.verify.mockRejectedValueOnce(Error("Worker still active"));
 await expect(reconcileConfirmedMonitoringReceipt({...f.options,approval})).rejects.toThrow("Worker still active");
 expect(f.advance).not.toHaveBeenCalled();
});
test("missing canonical evidence or moving main prevents reconciliation",async()=>{
 const f=await fixture(),approval=await f.approve();
 f.reader.snapshot.mockResolvedValueOnce({commitSha:commit,files:[{batch:{schemaVersion:1,year:2027,observations:[anchor]}}]});
 await expect(reconcileConfirmedMonitoringReceipt({...f.options,approval})).rejects.toThrow("Reserved notification evidence mismatch");
 f.reader.mainHead.mockResolvedValueOnce(commit).mockResolvedValueOnce("c".repeat(40));
 await expect(reconcileConfirmedMonitoringReceipt({...f.options,approval})).rejects.toThrow("Main advanced");
 expect(f.advance).not.toHaveBeenCalled();
});

test("missing receipt recovery persists verified acceptance before review checkpoint without resending",async()=>{
 const f=await fixture({receipt:false}),approval={...await f.approve(),providerId};
 const lookup=jest.fn(async()=>({providerId,createdAt:now,payloadProof:"c".repeat(64)}));
 expect(await reconcileMissingMonitoringReceipt({...f.options,approval,makeReceiptReader:()=>lookup})).toMatchObject({status:"reconciled",reviewId:f.reviewId,leaseReleased:false});
 expect(f.advance.mock.calls.map(c=>c[0])).toEqual(["provider","reviews"]);
 expect(f.states.provider.journal.state.records[0].providerId).toBe(providerId);
 expect((await f.inspect()).reasons).toEqual(["lease-held"]);
 expect(f.send).toHaveBeenCalledTimes(1);
 expect(lookup).toHaveBeenCalledTimes(1);
});
test("unconfirmed lookup keeps both journals unchanged",async()=>{
 const f=await fixture({receipt:false}),approval={...await f.approve(),providerId};
 const lookup=jest.fn(async()=>{throw Error("Provider lookup unconfirmed");});
 await expect(reconcileMissingMonitoringReceipt({...f.options,approval,makeReceiptReader:()=>lookup})).rejects.toThrow("Provider lookup unconfirmed");
 expect(f.advance).not.toHaveBeenCalled();
});
test("partial receipt recovery can resume using the existing confirmed path",async()=>{
 const f=await fixture({receipt:false}),approval={...await f.approve(),providerId},original=f.advance.getMockImplementation();
 f.advance.mockImplementation(async(kind,change)=>{
  if(kind==="reviews")throw Error("Lost review checkpoint");
  return original(kind,change);
 });
 await expect(reconcileMissingMonitoringReceipt({...f.options,approval,makeReceiptReader:()=>async()=>({providerId,createdAt:now,payloadProof:"c".repeat(64)})})).rejects.toThrow("Lost review checkpoint");
 expect(f.states.provider.journal.state.records[0].providerId).toBe(providerId);
 f.advance.mockImplementation(original);
 expect((await reconcileConfirmedMonitoringReceipt({...f.options,approval:await f.approve()})).status).toBe("reconciled");
 expect(f.send).toHaveBeenCalledTimes(1);
});
