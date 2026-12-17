import {Buffer} from "node:buffer";
// Submit only an already staged and independently validated evidence commit.
// A durable prepared journal entry must precede this operation. Never merge,
// force-push, or retry an ambiguous POST within the same invocation.
import {verifyMonitoringEvidenceProposal} from "./sourceMonitoringPublication.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const repo="SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function createMonitoringPublicationSubmitter({token,reader,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/[\r\n]/.test(token)&&typeof reader?.snapshot==="function"&&typeof reader.changedPaths==="function"&&typeof reader.mainHead==="function","Invalid publication submission controls");
 async function api(path,method="GET",body){
  const response=await fetchImpl(root+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},...(body?{body:JSON.stringify(body)}:{})});
  need(response.status===(method==="POST"?201:200),"Publication API result unconfirmed");
  const stream=response.body?.getReader();need(stream,"Missing publication response");
  let size=0;const chunks=[];
  try{for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Publication response too large");chunks.push(Buffer.from(value));}
   return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
 }
 return async function submit({prepared,branch}){
  need(prepared?.status==="prepared"&&typeof branch==="string"&&/^ops\/source-monitoring-evidence-[a-f0-9]{40}$/.test(branch)&&branch.endsWith(prepared.headCommit),"Invalid prepared publication branch");
  const {baseCommit,headCommit}=prepared;
  const proof=verifyMonitoringEvidenceProposal({base:await reader.snapshot(baseCommit),candidate:await reader.snapshot(headCommit),changedPaths:await reader.changedPaths(baseCommit,headCommit)});
  need(proof.proposalDigest===prepared.proposalDigest&&JSON.stringify(proof.observationIds)===JSON.stringify(prepared.observationIds),"Prepared publication proof mismatch");
  const ref=await api("/git/ref/heads/"+branch);
  need(ref.ref==="refs/heads/"+branch&&ref.object?.type==="commit"&&ref.object.sha===headCommit,"Publication branch changed");
  const validate=pr=>{
   need(Number.isSafeInteger(pr?.number)&&pr.number>0&&pr.head?.sha===headCommit&&pr.head.ref===branch&&pr.head.repo?.full_name===repo&&pr.base?.ref==="main"&&pr.base.repo?.full_name===repo,"Unexpected publication PR");
   return {prNumber:pr.number,proposalDigest:proof.proposalDigest};
  };
  const matches=await api("/pulls?state=all&head="+encodeURIComponent("SachinKainth:"+branch)+"&base=main&per_page=100");
  need(Array.isArray(matches)&&matches.length<=1,"Ambiguous publication PR");
  if(matches.length)return validate(matches[0]);
  need(await reader.mainHead()===baseCommit,"Publication base advanced");
  return validate(await api("/pulls","POST",{title:"Append automated source monitoring observations",head:branch,base:"main",body:"Observation-only proposal. Digest: "+proof.proposalDigest+". No editorial promotion. Refs #739."}));
 };
}
