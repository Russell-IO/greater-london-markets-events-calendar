// Recover a prepared immutable commit's deterministic branch. Only create
// a missing ref after independently verifying the journal's exact proposal.
import {Buffer} from "node:buffer";
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export function createMonitoringPreparedBranchRecovery({token,reader,assertOwned,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof reader?.snapshot==="function"&&typeof reader.changedPaths==="function"&&typeof reader.mainHead==="function"&&typeof assertOwned==="function","Invalid branch recovery controls");
 async function api(path,method="GET",body){
  await assertOwned();
  const response=await fetchImpl(root+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},...(body?{body:JSON.stringify(body)}:{})});
  if(method==="GET"&&response.status===404){await response.body?.cancel();await assertOwned();return null;}
  if(response.status!==(method==="POST"?201:200)){await response.body?.cancel();throw Error("Prepared branch API unconfirmed");}
  const stream=response.body?.getReader();need(stream,"Missing branch response");
  let size=0;const chunks=[];
  try{for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Branch response too large");chunks.push(Buffer.from(value));}
   const result=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
   await assertOwned();return result;
  }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
 }
 return async function ensureBranch(entry,branch){
  need(entry?.status==="prepared"&&sha(entry.baseCommit)&&sha(entry.headCommit)&&entry.baseCommit!==entry.headCommit&&branch==="ops/source-monitoring-evidence-"+entry.headCommit,"Invalid prepared branch identity");
  await assertOwned();
  const proof=verifyMonitoringEvidenceProposal({base:await reader.snapshot(entry.baseCommit),candidate:await reader.snapshot(entry.headCommit),changedPaths:await reader.changedPaths(entry.baseCommit,entry.headCommit)});
  need(proof.proposalDigest===entry.proposalDigest&&JSON.stringify(proof.observationIds)===JSON.stringify(entry.observationIds),"Prepared branch proof mismatch");
  const path="/git/ref/heads/"+branch;
  const exact=ref=>ref?.ref==="refs/heads/"+branch&&ref.object?.type==="commit"&&ref.object.sha===entry.headCommit;
  const existing=await api(path);
  if(existing!==null){need(exact(existing),"Prepared branch conflicts");return true;}
  need(await reader.mainHead()===entry.baseCommit,"Missing branch has stale base");
  // Create-only. An ambiguous response is reconciled by reading the exact
  // deterministic ref, never by overwriting it or retrying the POST.
  try{await api("/git/refs","POST",{ref:"refs/heads/"+branch,sha:entry.headCommit});}catch{await assertOwned();}
  need(exact(await api(path)),"Prepared branch creation unconfirmed");
  return true;
 };
}
