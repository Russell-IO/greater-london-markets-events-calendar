/** @jest-environment node */
import {readFileSync} from "node:fs";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {verifyMonitoringEvidenceProposal,confirmMonitoringEvidencePublication} from "../scripts/evidence/sourceMonitoringPublication.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const root="docs/research/evidence/2027/published-verification/";
const paths=[root+"fixture-a.json",root+"fixture-b.json"];
const anchors=config.sources.slice(0,2).map(({sourceId,anchorObservationId})=>({id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"}));
const initial=()=>anchors.map(anchor=>({schemaVersion:1,year:2027,observations:[anchor],checks:[]}));
const snap=(commitSha,batches)=>({commitSha,files:batches.map((batch,i)=>({path:paths[i],batch}))});
const add=(batches,index,day)=>prepareMonitoringEvidence({config,batches,report:{rows:[]},sourceId:anchors[index].sourceId,targetYear:2027,consultedAt:"2026-12-"+day+"T12:00:00Z",result:{kind:"http",status:404}}).batches;
const baseSha="a".repeat(40),headSha="b".repeat(40),mergeSha="c".repeat(40);
function fixture(){
 const batches=initial();
 const next=add(add(add(batches,0,23),1,23),0,24);
 const base=snap(baseSha,batches),candidate=snap(headSha,next),merged=snap(mergeSha,next);
 const input={base,candidate,changedPaths:paths};
 const merge={merged:true,baseBranch:"main",baseCommit:baseSha,headCommit:headSha,mergeCommit:mergeSha,requiredChecksPassed:true};
 return {input,merged,merge};
}
test("validates append-only multi-source proposal and exact protected merge",()=>{
 const {input,merged,merge}=fixture();
 const proof=verifyMonitoringEvidenceProposal(input);
 expect(proof.changes.map(c=>c.path)).toEqual(paths);
 expect(proof.observationIds).toHaveLength(3);
 expect(verifyMonitoringEvidenceProposal({...input,candidate:{...input.candidate,files:[...input.candidate.files].reverse()}})).toEqual(proof);
 expect(confirmMonitoringEvidencePublication({...input,proof,merged,merge})).toEqual({status:"published",mergeCommit:mergeSha,proposalDigest:proof.proposalDigest,observationIds:proof.observationIds});
});
test("rejects collateral calendar, workflow or unreported evidence changes",()=>{
 const {input}=fixture();
 for(const path of ["js/data/2027/calendar.js",".github/workflows/ci.yml",root+"extra.json"]){
  expect(()=>verifyMonitoringEvidenceProposal({...input,changedPaths:[...paths,path]})).toThrow("unexpected changed paths");
 }
 expect(()=>verifyMonitoringEvidenceProposal({...input,changedPaths:[paths[0]]})).toThrow("unexpected changed paths");
 expect(()=>verifyMonitoringEvidenceProposal({...input,changedPaths:[...paths,paths[0]]})).toThrow("unexpected changed paths");
});
test("rejects rewritten source anchor, edited checks, removed observations and new batch",()=>{
 const {input}=fixture();
 const mutate=fn=>{const copy=JSON.parse(JSON.stringify(input));fn(copy.candidate.files);return copy;};
 expect(()=>verifyMonitoringEvidenceProposal(mutate(f=>{f[0].batch.observations[0].facts="Changed";}))).toThrow("rewrites");
 expect(()=>verifyMonitoringEvidenceProposal(mutate(f=>{f[0].batch.checks.push({status:"supported"});}))).toThrow("rewrites");
 expect(()=>verifyMonitoringEvidenceProposal(mutate(f=>{f[0].batch.observations.pop();f[0].batch.observations.pop();}))).toThrow("unexpected changed paths");
 expect(()=>verifyMonitoringEvidenceProposal(mutate(f=>{f.push({path:root+"new.json",batch:{schemaVersion:1,year:2027,observations:[],checks:[]}});}))).toThrow("inventory");
});
test("rejects non-monitoring append and forged evidence chain",()=>{
 const {input}=fixture();
 const candidate=JSON.parse(JSON.stringify(input.candidate));
 candidate.files[0].batch.observations.push({...anchors[0],id:"unrelated"});
 expect(()=>verifyMonitoringEvidenceProposal({...input,candidate})).toThrow("observation-only");
 const broken=JSON.parse(JSON.stringify(input.candidate));
 broken.files[0].batch.observations.at(-1).monitoring.priorObservationId=null;
 expect(()=>verifyMonitoringEvidenceProposal({...input,candidate:broken})).toThrow();
});
test("never confirms staged, stale-base, failed-check or mismatched merge",()=>{
 const {input,merged,merge}=fixture(),proof=verifyMonitoringEvidenceProposal(input);
 for(const change of [{merged:false},{baseBranch:"other"},{baseCommit:"d".repeat(40)},{headCommit:"d".repeat(40)},{requiredChecksPassed:false},{mergeCommit:"d".repeat(40)}]){
  expect(()=>confirmMonitoringEvidencePublication({...input,proof,merged,merge:{...merge,...change}})).toThrow("Protected merge");
 }
 expect(()=>confirmMonitoringEvidencePublication({...input,proof:{...proof,proposalDigest:"bad"},merged,merge})).toThrow("proof mismatch");
 expect(()=>confirmMonitoringEvidencePublication({...input,proof,merged:snap(mergeSha,initial()),merge})).toThrow("does not match");
});
