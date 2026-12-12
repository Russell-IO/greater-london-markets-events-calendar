// Explicit owner-triggered direct-provider rehearsal; synthetic records only.
// Keep the isolated receipt branch for review. Never resend on a workflow rerun.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {createEmailDeliveryJournal} from "./cutoverEmailDeliveryJournal.js";
import {createDirectResendTransport} from "./cutoverDirectResend.js";
const repo="SachinKainth/greater-london-markets-events-calendar",api="https://api.github.com/repos/"+repo;
const report={schemaVersion:1,scope:"Isolated direct Resend delivery; inbox confirmation remains manual",status:"failed",checks:{}};
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
try{
 const e=process.env,runId=e.GITHUB_RUN_ID;
 need(e.GITHUB_REPOSITORY===repo&&e.GITHUB_REPOSITORY_ID==="1187438579"&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.CUTOVER_ARMED!=="calendar-2027"&&e.CONFIRM_DELIVERY_TEST==="send-cutover-test-email"&&/^[1-9][0-9]*$/.test(runId??"")&&e.GITHUB_RUN_ATTEMPT==="1"&&e.GH_TOKEN,"Delivery test not authorized; do not rerun an uncertain test");
 const branch="ops/cutover-email-drill-"+runId,ref="refs/heads/"+branch,key="calendar-2027:delivery-drill:"+runId;
 const email={key,subject:"Calendar 2027 cutover — delivery rehearsal",text:"Synthetic cutover delivery rehearsal. No production change. Two identical provider requests are planned; please verify exactly one message arrived. Test identity: "+key};
 const journal=()=>createEmailDeliveryJournal({token:e.GH_TOKEN,drillBranch:branch});
 const options={token:e.CUTOVER_RESEND_TOKEN,sender:e.CUTOVER_EMAIL_SENDER,recipient:e.CUTOVER_EMAIL_RECIPIENT};
 const make=fetchImpl=>createDirectResendTransport({...options,journal:journal(),fetchImpl});
 // Validate all provider settings before creating any branch.
 make(globalThis.fetch);
 async function github(method,path,body,status){
  const res=await fetch(api+path,{method,redirect:"error",signal:AbortSignal.timeout(20000),headers:{Authorization:"Bearer "+e.GH_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
  need(res.status===status,"Isolated drill GitHub request failed");
  return status===404?null:res.json();
 }
 await github("GET","/git/ref/heads/"+branch,null,404);
 const tree=await github("POST","/git/trees",{tree:[{path:"README.txt",mode:"100644",type:"blob",content:"Synthetic email rehearsal "+runId+"\n"}]},201);
 need(sha(tree.sha),"Invalid isolated tree");
 const root=await github("POST","/git/commits",{message:"Isolated synthetic email rehearsal "+runId,tree:tree.sha,parents:[]},201);
 need(sha(root.sha),"Invalid isolated commit");
 const created=await github("POST","/git/refs",{ref,sha:root.sha},201);
 need(created.ref===ref&&created.object?.sha===root.sha,"Isolated branch not confirmed");
 report.branch=branch;report.key=key;report.checks.isolatedBranch="passed";
 let posts=0,lost=false,firstId;
 const loseResponse=async(url,opts)=>{
  posts++;const res=await fetch(url,opts);
  if(res.ok){firstId=(await res.json()).id;lost=typeof firstId==="string";if(lost)throw Error("Synthetic lost successful response");}
  return res;
 };
 let uncertain=false;
 try{await make(loseResponse)(email);}catch(error){uncertain=error.message==="Direct email acceptance uncertain";}
 need(lost&&uncertain&&posts===1,"Expected successful provider response loss not established");
 report.checks.lostAcknowledgement="passed";
 const retry=async(url,opts)=>{
  posts++;const res=await fetch(url,opts);
  if(res.ok)need((await res.clone().json()).id===firstId,"Provider returned a different delivery ID");
  return res;
 };
 const receipt=await make(retry)(email);
 need(receipt.accepted===true&&receipt.key===key&&posts===2,"Identical provider retry not confirmed");
 report.checks.sameProviderReceipt="passed";
 const restart=await make(async()=>{posts++;throw Error("Unexpected duplicate POST");})(email);
 need(restart.accepted===true&&restart.key===key&&posts===2,"Persistent receipt restart failed");
 report.checks.restartDeduplicated="passed";
 Object.assign(report,{status:"accepted-twice",providerRequests:posts,inboxConfirmation:"required",receiptBranch:"retained for review; do not rerun"});
}catch{report.error="Delivery test failed or acceptance uncertain; review inbox and isolated receipt branch before any new test";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
