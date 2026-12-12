// Explicit owner-reviewed initialization. Never resets an existing ledger.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {CUTOVER} from "./cutoverPlan.js";
import {newLedger} from "./cutoverLedger.js";
import {STATE_BRANCH,STATE_PATH} from "./cutoverStore.js";
const api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export function initializationPlan({now,armed,confirmation,mainSha}){
 need(Number.isFinite(now)&&now<Date.parse(CUTOVER.start),"Initialization window closed");
 need(armed!==true&&confirmation==="initialize-calendar-2027"&&sha(mainSha),"Initialization not authorized");
 return {branch:STATE_BRANCH,path:STATE_PATH,mainSha,ledger:newLedger()};
}
export async function initializeCutoverState({token,fetchImpl=globalThis.fetch,...intent}){
 const plan=initializationPlan(intent);
 need(typeof token==="string"&&token.length>0,"Missing initialization credential");
 async function request(method,path,body,optional=false){
  const r=await fetchImpl(api+path,{method,redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(optional&&r.status===404)return null;
  need(r.ok,"State initialization HTTP "+r.status);
  return r.json();
 }
 const get=(p,optional=false)=>request("GET",p,null,optional),post=(p,b)=>request("POST",p,b);
 const refPath="/git/ref/heads/"+plan.branch;
 const assertAbsent=async()=>need(await get(refPath,true)===null,"State branch already exists; never reset");
 const assertMain=async()=>need((await get("/branches/main")).commit?.sha===plan.mainSha,"Main changed");
 await assertMain();await assertAbsent();
 for(const mode of ["activate","rollback"]){
  need(await get("/git/ref/heads/ops/calendar-2027-"+mode,true)===null,"Release branch already exists");
  const prs=await get("/pulls?state=all&head="+encodeURIComponent("SachinKainth:ops/calendar-2027-"+mode)+"&base=main&per_page=100");
  need(Array.isArray(prs)&&prs.length===0,"Release PR already exists");
 }
 const base=await get("/git/commits/"+plan.mainSha);
 need(base.sha===plan.mainSha&&sha(base.tree?.sha),"Invalid base tree");
 const content=JSON.stringify(plan.ledger,null,2)+"\n",bytes=Buffer.from(content),blobSha=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 const tree=await post("/git/trees",{base_tree:base.tree.sha,tree:[{path:plan.path,mode:"100644",type:"blob",content}]});
 need(sha(tree.sha),"Invalid state tree");
 const commit=await post("/git/commits",{message:"Initialize 2027 cutover state",tree:tree.sha,parents:[plan.mainSha]});
 need(sha(commit.sha),"Invalid state commit");
 await assertMain();await assertAbsent();
 // One atomic ref creation. No update/ref force or deletion. If acknowledgement
 // is lost, the operator inspects the existing ref rather than retrying writes.
 const created=await post("/git/refs",{ref:"refs/heads/"+plan.branch,sha:commit.sha});
 need(created.ref==="refs/heads/"+plan.branch&&created.object?.sha===commit.sha,"State branch creation uncertain");
 const readback=await get("/contents/"+plan.path+"?ref="+commit.sha);
 need(readback.type==="file"&&readback.path===plan.path&&readback.sha===blobSha&&readback.encoding==="base64"&&Buffer.from(readback.content,"base64").equals(bytes),"State ledger readback mismatch");
 need((await get(refPath)).object?.sha===commit.sha,"State branch advanced unexpectedly");
 return {branch:plan.branch,commit:commit.sha,blobSha};
}
