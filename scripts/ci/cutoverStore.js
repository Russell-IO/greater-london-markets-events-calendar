// Dedicated non-production ledger storage. No CLI entry point, branch creation,
// auto-initialization or writes to main. Caller must supply a trusted transition
// function, serialize release writers, and reconcile external side effects.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
import {setTimeout as sleep} from "node:timers/promises";
import {nextLedger} from "./cutoverLedger.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
export const STATE_BRANCH="ops/calendar-2027-cutover-state";
export const STATE_PATH="cutover-state/2027.json";
const endpoint="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar/contents/"+STATE_PATH;
const shaPattern=/^[a-f0-9]{40}$/;
const maxBytes=128*1024;
const blobSha=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
function checked(condition,message){if(!condition)throw new Error(message);}
export class InvalidCutoverLedgerError extends Error {
 constructor(message){super(message);this.name="InvalidCutoverLedgerError";}
}
const validate=validatePersistedLedger;
function encode(ledger){
 validate(ledger);
 const bytes=Buffer.from(JSON.stringify(ledger,null,2)+"\n","utf8");
 checked(bytes.length<=maxBytes,"Ledger too large");
 return bytes;
}
export function createCutoverStore({token,fetchImpl=globalThis.fetch,drillBranch=null,delay=sleep}){
 checked(typeof token==="string"&&token.length>0,"Missing release storage credential");
 checked(typeof fetchImpl==="function","Missing transport");
 checked(drillBranch===null||(/^ops\/cutover-storage-drill-[1-9][0-9]*-[1-9][0-9]*$/).test(drillBranch),"Invalid isolated drill branch");
 const branch=drillBranch??STATE_BRANCH;
 async function request(method,url,body){
  let response;
  try{
   response=await fetchImpl(url,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{
    Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28",
    ...(body?{"Content-Type":"application/json"}:{})
   },...(body?{body:JSON.stringify(body)}:{})});
  }catch{throw new Error("Ledger "+method+" transport failed");}
  if(!response.ok)throw new Error("Ledger "+method+" HTTP "+response.status);
  try{return await response.json();}catch{throw new Error("Ledger "+method+" invalid response");}
 }
 async function read(){
  const result=await request("GET",endpoint+"?ref="+encodeURIComponent(branch));
  try{
   checked(result?.type==="file"&&result.path===STATE_PATH&&result.encoding==="base64"&&typeof result.content==="string"&&shaPattern.test(result.sha??""),"Invalid ledger file response");
   const bytes=Buffer.from(result.content,"base64");
   checked(bytes.length<=maxBytes&&bytes.length===result.size&&blobSha(bytes)===result.sha,"Ledger content integrity mismatch");
   let ledger;
   try{ledger=JSON.parse(bytes.toString("utf8"));}catch{throw new Error("Invalid ledger JSON");}
   validate(ledger);
   return {ledger,blobSha:result.sha};
  }catch(error){throw new InvalidCutoverLedgerError(error.message);}
 }
 async function advance({expectedBlobSha,expectedRevision,event,transition}){
  checked(shaPattern.test(expectedBlobSha??"")&&Number.isSafeInteger(expectedRevision)&&typeof transition==="function","Missing expected ledger identity");
  const before=await read();
  checked(before.blobSha===expectedBlobSha&&before.ledger.revision===expectedRevision,"Stale ledger identity");
  const canonical=JSON.parse(JSON.stringify(nextLedger(before.ledger,event,expectedRevision)));
  const next=transition(before.ledger,event,expectedRevision);
  const bytes=encode(next);
  checked(next.revision===expectedRevision+1,"Transition must advance exactly one revision");
  // Replay alone cannot prevent a caller from supplying a different coherent
  // history. Require the exact canonical extension of the prior state.
  checked(isDeepStrictEqual(next,canonical),"Transition must preserve the exact prior history");
  const wanted=blobSha(bytes);
  // Never retry a PUT blindly. A lost response may mean the write succeeded.
  let writeError=null;
  try{
   await request("PUT",endpoint,{message:"Record 2027 cutover revision "+next.revision,branch,sha:before.blobSha,content:bytes.toString("base64")});
  }catch(error){writeError=error;}
  // Contents API readback can temporarily lag a successful write. Retry only
  // reads of the unchanged prior blob; never repeat PUT or accept another state.
  let after=await read();
  for(const ms of [250,500,1000,2000,4000]){
   if(after.blobSha!==before.blobSha)break;
   await delay(ms);
   after=await read();
  }
  if(after.blobSha===wanted&&after.ledger.revision===next.revision)
   return {...after,reconciled:writeError!==null};
  if(writeError)throw writeError;
  throw new Error("Ledger write readback mismatch");
 }
 return {read,advance};
}
