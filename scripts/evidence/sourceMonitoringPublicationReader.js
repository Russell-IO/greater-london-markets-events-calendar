// Read-only, bounded GitHub transport for immutable canonical snapshots.
// No credentials are persisted and no branch protection is bypassed.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const folder="docs/research/evidence/2027/published-verification/";
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const need=(ok,message)=>{if(!ok)throw Error(message);};
export function createMonitoringPublicationReader({token,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/[\r\n]/.test(token)&&typeof fetchImpl==="function","Invalid publication reader configuration");
 async function get(path,limit=8*1024*1024){
  const response=await fetchImpl(root+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  need(response.status===200,"Publication GitHub read failed");
  const reader=response.body?.getReader();need(reader,"Missing GitHub response");
  const chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=limit,"Publication response exceeds limit");chunks.push(Buffer.from(value));}
   return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 async function tree(commitSha){
  need(sha(commitSha),"Invalid immutable commit");
  const commit=await get("/git/commits/"+commitSha);
  need(commit.sha===commitSha&&sha(commit.tree?.sha),"Commit identity mismatch");
  const result=await get("/git/trees/"+commit.tree.sha+"?recursive=1");
  need(result.sha===commit.tree.sha&&result.truncated===false&&Array.isArray(result.tree)&&result.tree.length<=100000,"Incomplete Git tree");
  const files=new Map();
  for(const item of result.tree){
   need(typeof item.path==="string"&&!files.has(item.path)&&sha(item.sha)&&["blob","tree","commit"].includes(item.type)&&typeof item.mode==="string","Invalid Git tree entry");
   files.set(item.path,item);
  }
  return files;
 }
 async function snapshot(commitSha){
  const entries=await tree(commitSha),files=[];
  for(const [path,item] of [...entries].sort(([a],[b])=>a<b?-1:a>b?1:0)){
   if(!path.startsWith(folder)||!path.endsWith(".json"))continue;
   need(/^[-a-zA-Z0-9._]+\.json$/.test(path.slice(folder.length))&&item.type==="blob"&&item.mode==="100644"&&Number.isSafeInteger(item.size)&&item.size>=0&&item.size<=2*1024*1024,"Invalid canonical blob");
   const blob=await get("/git/blobs/"+item.sha,4*1024*1024);
   need(blob.sha===item.sha&&blob.encoding==="base64"&&typeof blob.content==="string"&&blob.size===item.size,"Blob identity mismatch");
   const bytes=Buffer.from(blob.content,"base64");
   need(bytes.length===item.size&&createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")===item.sha,"Blob integrity mismatch");
   files.push({path,batch:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))});
   need(files.length<=1000,"Canonical snapshot exceeds file limit");
  }
  need(files.length>0,"Missing canonical evidence");
  return {commitSha,files};
 }
 async function changedPaths(base,head){
  const [a,b]=await Promise.all([tree(base),tree(head)]);
  return [...new Set([...a.keys(),...b.keys()])].filter(path=>{
   const x=a.get(path),y=b.get(path);
   if(x?.type==="tree"&&y?.type==="tree")return false;
   if((!x&&y?.type==="tree")||(!y&&x?.type==="tree"))return false;
   return x?.sha!==y?.sha||x?.mode!==y?.mode||x?.type!==y?.type;
  }).sort();
 }
 async function mainHead(){
  const ref=await get("/git/ref/heads/main");
  need(ref.ref==="refs/heads/main"&&ref.object?.type==="commit"&&sha(ref.object.sha),"Invalid main reference");
  return ref.object.sha;
 }
 return {snapshot,changedPaths,mainHead};
}
