// Compose the live controller operations, but do not invoke them or arm a release.
// All repository reads use exact commit references, never executable remote JS.
import {Buffer} from "node:buffer";
import {TextDecoder} from "node:util";
import {CUTOVER} from "./cutoverPlan.js";
import {createCutoverWriter} from "./cutoverWriter.js";
import {createCutoverVerification} from "./cutoverVerification.js";
import {createVerificationDispatcher} from "./cutoverVerificationDispatch.js";
import {createArtifactReader} from "./cutoverArtifactReader.js";
import {createVerificationJournal} from "./cutoverVerificationJournal.js";
import {createDurableVerificationCollector} from "./cutoverDurableVerification.js";
import {createCloudflarePreviewResolver} from "./cutoverPreviewDiscovery.js";
const repo="SachinKainth/greater-london-markets-events-calendar",api="https://api.github.com/repos/"+repo;
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export function createCurrentReader({token,fetchImpl=globalThis.fetch}){
 need(typeof token==="string"&&token.length>0,"Missing repository read credential");
 async function request(path,raw=false){
  let res;
  try{res=await fetchImpl(api+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(30000),headers:{Accept:raw?"application/vnd.github.raw+json":"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"}});}
  catch{throw Error("Current repository read transport failed");}
  need(res.ok,"Current repository read HTTP "+res.status);
  return res;
 }
 async function main(){
  const p=await (await request("/branches/main")).json();
  need(p.name==="main"&&p.protected===true&&sha(p.commit?.sha),"Untrusted main branch identity");
  return p.commit.sha;
 }
 async function file(path,ref,limit){
  const res=await request("/contents/"+path+"?ref="+ref,true);
  need(res.body,"Missing repository file stream");
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=limit,"Repository file exceeds bound");chunks.push(Buffer.from(value));}
  }finally{await reader.cancel().catch(()=>{});}
  return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks));
 }
 function declaration(text,pattern,label){
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&& !s.startsWith("//"));
  const match=lines.length===1&&lines[0].match(pattern);
  need(match,"Unexpected "+label+" configuration");
  return match;
 }
 return async function current(){
  const ref=await main();
  const [calendar,postcode,lockText,dataText]=await Promise.all([
   file("config/calendar.config.js",ref,16384),file("config/postcode.config.js",ref,16384),
   file("docs/architecture/postcode-published-lock.json",ref,128*1024),
   file("data/"+CUTOVER.targetYear+"/calendar.json",ref,32*1024*1024)
  ]);
  const year=Number(declaration(calendar,/^export const ACTIVE_YEAR = ([0-9]{4});$/,"year")[1]);
  const m=declaration(postcode,/^export const POSTCODE_RELEASE = Object\.freeze\(\{enabled:(true|false),snapshotSha256:(null|"[a-f0-9]{64}")\}\);$/,"postcode");
  const gate={enabled:m[1]==="true",snapshotSha256:JSON.parse(m[2])};
  let lock,data;
  try{lock=JSON.parse(lockText);data=JSON.parse(dataText);}catch{throw Error("Invalid release lock or target data JSON");}
  need(await main()===ref,"Main changed during current state read");
  return {sha:ref,year,postcode:gate,lock,data};
 };
}
export function createCutoverOperations({token,fetchImpl=globalThis.fetch,clock=Date.now,verificationContext,recordProduction}){
 const current=createCurrentReader({token,fetchImpl});
 const writer=createCutoverWriter({token,fetchImpl,clock});
 const resolvePreview=createCloudflarePreviewResolver({token,fetchImpl});
 const dispatcher=createVerificationDispatcher({token,fetchImpl,clock});
 const reader=createArtifactReader({token,fetchImpl});
 const collectEvidence=verificationContext?createDurableVerificationCollector({journal:verificationContext.journal??createVerificationJournal({token,fetchImpl}),dispatcher,reader,actorId:verificationContext.actorId,revision:verificationContext.revision,attempt:1,clock}):undefined;
 const verification=createCutoverVerification({token,fetchImpl,clock,resolvePreview,dispatcher,reader,collectEvidence});
 const verifyProduction=async intent=>{
  const result=await verification.verifyProduction(intent);
  if(recordProduction)await recordProduction({intent,result});
  return result;
 };
 return {current,...writer,...verification,verifyProduction};
}
