// Create-only initialization for an explicitly authorized isolated drill.
// No production branch, source retrieval, deployment or existing ref update.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {initialSharedMonitoringFiles} from "./sourceMonitoringSharedStore.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const drill=v=>typeof v==="string"&&/^ops\/source-monitoring-storage-drill-[1-9][0-9]*-[1-9][0-9]*$/.test(v);
const blob=content=>createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex");

export async function initializeMonitoringDrill({enabled=false,branch,token,fetchImpl=globalThis.fetch}={}){
 if(enabled!==true)return {status:"disabled"};
 need(drill(branch)&&typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof fetchImpl==="function","Invalid monitoring initialization controls");
 async function api(path,method="GET",body,missing=false){
  const response=await fetchImpl(root+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},...(body?{body:JSON.stringify(body)}:{})});
  if(missing&&response.status===404){await response.body?.cancel();return null;}
  need(response.status===(method==="POST"?201:200),"Monitoring initialization API result unconfirmed");
  const stream=response.body?.getReader();need(stream,"Missing initialization response");
  const chunks=[];let size=0;
  try{
   for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=1024*1024,"Initialization response exceeds limit");chunks.push(Buffer.from(value));}
   return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
 }
 const ref="refs/heads/"+branch,refPath="/git/ref/heads/"+branch;
 need(await api(refPath,"GET",undefined,true)===null,"Monitoring drill branch already exists");
 const files=initialSharedMonitoringFiles();
 const expected=new Map(files.map(f=>[f.path,blob(f.content)]));
 // No base_tree: the initial tree contains only the seven operational
 // documents. No inherited application code, workflows or deployment files.
 const tree=await api("/git/trees","POST",{tree:files.map(f=>({...f,mode:"100644",type:"blob"}))});
 need(sha(tree.sha),"Initialization tree unconfirmed");
 const snapshot=await api("/git/trees/"+tree.sha+"?recursive=1");
 need(snapshot.sha===tree.sha&&snapshot.truncated===false&&Array.isArray(snapshot.tree)&&snapshot.tree.length===files.length+1,"Incomplete initialization tree");
 const dirs=snapshot.tree.filter(e=>e.type==="tree");
 need(dirs.length===1&&dirs[0].path==="source-monitoring-state"&&dirs[0].mode==="040000"&&sha(dirs[0].sha),"Unexpected initialization directory");
 for(const file of snapshot.tree.filter(e=>e.type!=="tree")){
  need(file.type==="blob"&&file.mode==="100644"&&expected.has(file.path)&&expected.get(file.path)===file.sha,"Unexpected initialization file");
  expected.delete(file.path);
 }
 need(expected.size===0,"Missing initialization file");
 const commit=await api("/git/commits","POST",{message:"Initialize isolated source monitoring drill state",tree:tree.sha,parents:[]});
 need(sha(commit.sha)&&commit.tree?.sha===tree.sha&&Array.isArray(commit.parents)&&commit.parents.length===0,"Initialization commit unconfirmed");
 const pinned=await api("/git/commits/"+commit.sha);
 need(pinned.sha===commit.sha&&pinned.tree?.sha===tree.sha&&Array.isArray(pinned.parents)&&pinned.parents.length===0,"Initialization commit readback mismatch");
 // One create-only ref publication makes all journals visible together.
 // Never PATCH a ref or repeat an ambiguous POST. Read back exact identity.
 let failed=false;
 try{
  const created=await api("/git/refs","POST",{ref,sha:commit.sha});
  need(created.ref===ref&&created.object?.sha===commit.sha&&created.object.type==="commit","Initialization ref response mismatch");
 }catch{failed=true;}
 const actual=await api(refPath);
 need(actual.ref===ref&&actual.object?.type==="commit"&&actual.object.sha===commit.sha,"Initialization ref unconfirmed or conflicting");
 return {status:"initialized",branch,commitSha:commit.sha,reconciled:failed};
}
