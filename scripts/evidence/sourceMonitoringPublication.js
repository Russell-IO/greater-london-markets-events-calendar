// Pure validation of protected-PR evidence proposals. The caller must obtain
// complete immutable Git snapshots and a complete changed-path list from Git.
// No branch write, merge, editorial decision, or live permission is granted.
import {createHash} from "node:crypto";
import {isDeepStrictEqual as equal} from "node:util";
import {validateMonitoringAppend} from "./sourceMonitoringAppendGuard.js";
import {deriveMonitoringReviewQueue} from "./sourceMonitoringReviewQueue.js";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const digest=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const pathPattern=/^docs\/research\/evidence\/2027\/published-verification\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.json$/;
const clone=v=>JSON.parse(JSON.stringify(v));
function snapshot(input){
 need(input&&sha(input.commitSha)&&Array.isArray(input.files)&&input.files.length>0&&input.files.length<=10000,"Invalid canonical snapshot");
 const files=clone(input.files);
 need(files.every(f=>f&&Object.keys(f).sort().join(",")==="batch,path"&&typeof f.path==="string"&&pathPattern.test(f.path)&&f.batch?.schemaVersion===1&&f.batch.year===2027&&Array.isArray(f.batch.observations)&&Array.isArray(f.batch.checks))&&
  new Set(files.map(f=>f.path)).size===files.length,"Invalid canonical evidence files");
 files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 deriveMonitoringReviewQueue(files.map(f=>f.batch));
 return {commitSha:input.commitSha,files};
}
function compare(base,candidate,changedPaths){
 const before=snapshot(base),after=snapshot(candidate);
 const paths=before.files.map(f=>f.path);
 need(equal(paths,after.files.map(f=>f.path)),"Canonical file inventory changed");
 let batches=before.files.map(f=>f.batch);
 const expected=after.files.map(f=>f.batch),ids=[],changes=[];
 for(const [batchIndex,file] of after.files.entries()){
  const original=batches[batchIndex],proposed=file.batch;
  if(equal(original,proposed))continue;
  need(proposed.observations.length>original.observations.length&&
   equal({...proposed,observations:original.observations},original)&&
   equal(proposed.observations.slice(0,original.observations.length),original.observations),"Proposal rewrites canonical history or editorial data");
  const additions=proposed.observations.slice(original.observations.length);
  for(const observation of additions){
   const amended=batches.map((b,i)=>i===batchIndex?{...b,observations:[...b.observations,observation]}:b);
   need(validateMonitoringAppend(batches,{expectedBatches:batches,batches:amended,batchIndex,observation,changed:true,accessEvidence:observation.monitoring?.accessEvidence??null}),"Invalid observation-only proposal");
   batches=amended;ids.push(observation.id);
  }
  changes.push({path:file.path,beforeDigest:digest(original),afterDigest:digest(proposed),observationIds:additions.map(o=>o.id)});
 }
 need(changes.length>0&&equal(batches,expected),"Empty or invalid evidence proposal");
 // The complete repository diff is required, not just evidence paths.
 // No config, workflow, calendar or editorial changes may ride along.
 need(Array.isArray(changedPaths)&&changedPaths.every(p=>typeof p==="string")&&
  new Set(changedPaths).size===changedPaths.length&&equal([...changedPaths].sort(),changes.map(c=>c.path)),"Proposal contains unexpected changed paths");
 return {baseCommit:before.commitSha,headCommit:after.commitSha,changes,observationIds:ids,evidenceDigest:digest(after.files)};
}
export function verifyMonitoringEvidenceProposal({base,candidate,changedPaths}){
 const proof=compare(base,candidate,changedPaths);
 return {...proof,proposalDigest:digest(proof)};
}
// Requires trusted protected-merge metadata and a complete snapshot at the
// exact merge commit. If main advanced, fetch that immutable merge commit;
// current main ancestry and subsequent changes are a separate runtime check.
export function confirmMonitoringEvidencePublication({base,candidate,changedPaths,proof,merged,merge}){
 const verified=verifyMonitoringEvidenceProposal({base,candidate,changedPaths});
 need(equal(verified,proof),"Evidence proposal proof mismatch");
 need(merge?.merged===true&&merge.baseBranch==="main"&&merge.headCommit===verified.headCommit&&
  merge.baseCommit===verified.baseCommit&&sha(merge.mergeCommit)&&merge.mergeCommit===merged?.commitSha&&
  merge.requiredChecksPassed===true,"Protected merge not confirmed");
 const actual=snapshot(merged);
 need(digest(actual.files)===verified.evidenceDigest,"Merged canonical evidence does not match proposal");
 return {status:"published",mergeCommit:merge.mergeCommit,proposalDigest:verified.proposalDigest,observationIds:[...verified.observationIds]};
}
