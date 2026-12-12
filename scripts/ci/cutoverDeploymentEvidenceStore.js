// Immutable content-addressed records on the existing dedicated state branch.
// No raw provider response, arbitrary fields, or main writes.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {STATE_BRANCH} from "./cutoverStore.js";
import {deploymentEvidence} from "./cutoverDeploymentEvidence.js";
const api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createDeploymentEvidenceStore({token,fetchImpl=globalThis.fetch,delay=sleep}){
 need(typeof token==="string"&&token.length>0,"Missing evidence storage credential");
 async function request(method,path,body){
  const r=await fetchImpl(api+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(method==="GET"&&r.status===404)return null;
  need(r.ok,"Deployment evidence HTTP "+r.status);
  return r.json();
 }
 return async function record(input){
  const data=deploymentEvidence(input),bytes=Buffer.from(JSON.stringify(data)+"\n");
  const digest=createHash("sha256").update(bytes).digest("hex"),path="cutover-state/deployment-evidence/"+digest+".json";
  const expected=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  const read=async()=>{
   const f=await request("GET",path+"?ref="+encodeURIComponent(STATE_BRANCH));
   if(!f)return false;
   need(f.type==="file"&&f.path===path&&f.encoding==="base64"&&f.sha===expected&&f.size===bytes.length&&typeof f.content==="string"&&Buffer.from(f.content,"base64").equals(bytes),"Deployment evidence readback mismatch");
   return true;
  };
  if(!await read()){
   try{await request("PUT",path,{branch:STATE_BRANCH,message:"Record cutover deployment evidence "+digest,content:bytes.toString("base64")});}catch{/* Reconcile the exact immutable record, never repeat PUT. */}
   let confirmed=await read();
   for(const ms of [250,500,1000,2000,4000]){if(confirmed)break;await delay(ms);confirmed=await read();}
   need(confirmed,"Deployment evidence write uncertain");
  }
  return {digest:"sha256:"+digest,path,data};
 };
}
