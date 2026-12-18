// Stage append-only evidence in an immutable Git commit on a dedicated branch.
// Never update main, overwrite an existing branch, or retry an uncertain write.
import {Buffer} from "node:buffer";
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function createMonitoringEvidenceStager({token,reader,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof reader?.snapshot==="function"&&typeof reader.changedPaths==="function"&&typeof reader.mainHead==="function","Invalid staging controls");
 async function api(path,method="GET",body){
  const response=await fetchImpl(root+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},...(body?{body:JSON.stringify(body)}:{})});
  need(response.status===(method==="POST"?201:200),"Evidence staging API result unconfirmed");
  const stream=response.body?.getReader();need(stream,"Missing staging response");
  let size=0;const chunks=[];
  try{for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Staging response exceeds limit");chunks.push(Buffer.from(value));}
   return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
 }
 return async function stage({baseCommit,files,recordPrepared}){
  need(sha(baseCommit)&&Array.isArray(files)&&typeof recordPrepared==="function","Invalid staging proposal");
  const base=await reader.snapshot(baseCommit);
  const candidate={commitSha:baseCommit,files:JSON.parse(JSON.stringify(files))};
  const original=new Map(base.files.map(f=>[f.path,JSON.stringify(f.batch)]));
  const changedPaths=candidate.files.filter(f=>original.get(f.path)!==JSON.stringify(f.batch)).map(f=>f.path).sort();
  // Validate before creating any Git objects; the temporary head identity is
  // replaced by the actual commit identity before recording the final proof.
  const preliminary=verifyMonitoringEvidenceProposal({base,candidate,changedPaths});
  need(await reader.mainHead()===baseCommit,"Staging base advanced");
  const parent=await api("/git/commits/"+baseCommit);
  need(parent.sha===baseCommit&&sha(parent.tree?.sha),"Invalid staging parent");
  const tree=[];
  for(const change of preliminary.changes){
   const file=candidate.files.find(f=>f.path===change.path);
   const content=JSON.stringify(file.batch,null,2)+"\n";
   need(Buffer.byteLength(content)<=2*1024*1024,"Staged evidence blob exceeds limit");
   tree.push({path:change.path,mode:"100644",type:"blob",content});
  }
  const createdTree=await api("/git/trees","POST",{base_tree:parent.tree.sha,tree});
  need(sha(createdTree.sha),"Staged tree unconfirmed");
  const commit=await api("/git/commits","POST",{message:"Append source monitoring observations",tree:createdTree.sha,parents:[baseCommit]});
  need(sha(commit.sha)&&commit.sha!==baseCommit&&commit.tree?.sha===createdTree.sha&&commit.parents?.length===1&&commit.parents[0].sha===baseCommit,"Staged commit unconfirmed");
  const headCommit=commit.sha;
  const proof=verifyMonitoringEvidenceProposal({base,candidate:await reader.snapshot(headCommit),changedPaths:await reader.changedPaths(baseCommit,headCommit)});
  need(proof.evidenceDigest===preliminary.evidenceDigest&&JSON.stringify(proof.observationIds)===JSON.stringify(preliminary.observationIds),"Staged evidence differs from proposal");
  // Persist the immutable commit identity before creating a named ref.
  // A failed ref creation can then be reconciled from the journal.
  need(await recordPrepared(proof)===true,"Prepared publication not durable");
  const branch="ops/source-monitoring-evidence-"+headCommit;
  const ref=await api("/git/refs","POST",{ref:"refs/heads/"+branch,sha:headCommit});
  need(ref.ref==="refs/heads/"+branch&&ref.object?.type==="commit"&&ref.object.sha===headCommit,"Staging ref unconfirmed");
  return {branch,proof};
 };
}
