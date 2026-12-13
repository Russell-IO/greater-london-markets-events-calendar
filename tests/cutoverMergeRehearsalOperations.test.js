import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createMergeRehearsalOperations} from "../scripts/ci/cutoverMergeRehearsalOperations.js";
import {rehearsalIntent} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const intent=rehearsalIntent({runId:"123",attempt:1,mainSha:"a".repeat(40),baseSha:"b".repeat(40),actorId:368329762});
test("reject any noncanonical branch or path before network operations",()=>{
 const config={token:"test",intent,capture:async()=>{},fetchImpl:async()=>{throw Error("unexpected network");}};
 expect(()=>createMergeRehearsalOperations({...config,intent:{...intent,branch:"main"}})).toThrow("Invalid");
 expect(()=>createMergeRehearsalOperations({...config,intent:{...intent,path:"config/calendar.config.js"}})).toThrow("Noncanonical");
});
test("preflight drift and unrelated operations fail before any request",async()=>{
 const ops=createMergeRehearsalOperations({token:"test",intent,capture:async()=>({mainSha:"c".repeat(40),baseSha:intent.baseSha}),fetchImpl:async()=>{throw Error("unexpected network");}});
 await expect(ops.createInvalid(intent)).rejects.toThrow("baseline changed");
 await expect(ops.readPR(123)).rejects.toThrow("Unexpected");
 await expect(ops.merge(123,intent.baseSha)).rejects.toThrow("Unexpected");
 await expect(ops.correct(intent,intent.baseSha)).rejects.toThrow("Unexpected");
 await expect(ops.waitChecks(123,intent.baseSha,"success")).rejects.toThrow("Unexpected");
});

test.each(["initial","corrected","unrelated"])("adopt corrected PR with %s historical PR association, exact check identities and no writes",async(association)=>{
 const initial="c".repeat(40),head="d".repeat(40),calls=[];
 const pr={number:9,user:{id:intent.actorId},head:{repo:{id:1187438579},ref:intent.branch,sha:head},base:{repo:{id:1187438579},ref:"ops/cutover-merge-rehearsal",sha:intent.baseSha},draft:false,state:"open",merged:false};
 const response=data=>({status:200,json:async()=>data});
 const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
 const fetchImpl=async(url,opts)=>{
  calls.push(opts.method);
  const p=url.slice(root.length);
  if(p==="/pulls/9")return response(pr);
  if(p==="/git/commits/"+initial)return response({sha:initial,parents:[{sha:intent.baseSha}]});
  if(p==="/git/commits/"+head)return response({sha:head,parents:[{sha:initial}]});
  if(p==="/git/ref/heads/"+intent.branch)return response({ref:"refs/heads/"+intent.branch,object:{sha:head}});
  if(p.startsWith("/compare/"))return response({status:"ahead",behind_by:0,files:[{filename:intent.path,status:"added"}]});
  if(p.startsWith("/contents/")){
   const b=Buffer.from(p.endsWith(initial)?"Deliberately invalid synthetic rehearsal marker\n":intent.marker);
   return response({type:"file",path:intent.path,encoding:"base64",content:b.toString("base64"),size:b.length,sha:createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")});
  }
  if(p.startsWith("/actions/workflows/")){
   const ci=p.includes("/ci.yml"),file=ci?"ci.yml":"annual-metadata-provenance.yml",id=ci?11:12,conclusion=ci?"failure":"success";
   return response({total_count:1,workflow_runs:[{id,head_sha:initial,event:"pull_request",path:".github/workflows/"+file,head_repository:{id:1187438579},pull_requests:[{number:9,head:{sha:association==="initial"?initial:association==="corrected"?head:"e".repeat(40),ref:intent.branch,repo:{id:1187438579}},base:{sha:intent.baseSha,ref:"ops/cutover-merge-rehearsal",repo:{id:1187438579}}}],status:"completed",run_attempt:1,conclusion}]});
  }
  if(p.startsWith("/actions/runs/")){
   const ci=p.includes("/11/"),id=ci?11:12,job=ci?"build-test-lint":"annual-metadata-provenance",conclusion=ci?"failure":"success";
   return response({total_count:1,jobs:[{name:job,head_sha:initial,run_id:id,check_run_url:root+"/check-runs/"+id,status:"completed",conclusion}]});
  }
  if(p.startsWith("/check-runs/")){
   const ci=p.endsWith("/11"),id=ci?11:12;
   return response({id,name:ci?"build-test-lint":"annual-metadata-provenance",head_sha:initial,app:{id:15368,slug:"github-actions"},status:"completed",conclusion:ci?"failure":"success"});
  }
  throw Error("unexpected test endpoint");
 };
 const config={token:"test",intent,capture:async()=>({mainSha:intent.mainSha,baseSha:intent.baseSha}),fetchImpl};
 const ops=createMergeRehearsalOperations(config);
 if(association==="unrelated"){
  await expect(ops.adoptCorrected({prNumber:9,initialHead:initial,correctedHead:head})).rejects.toThrow("Original failed required check evidence unavailable");
  expect(calls.every(m=>m==="GET")).toBe(true);
  return;
 }
 await expect(ops.adoptCorrected({prNumber:9,initialHead:initial,correctedHead:head})).resolves.toBeUndefined();
 expect(calls.every(m=>m==="GET")).toBe(true);
 await expect(ops.adoptCorrected({prNumber:9,initialHead:initial,correctedHead:head})).rejects.toThrow("Invalid rehearsal recovery");
 const wrong=createMergeRehearsalOperations(config);
 await expect(wrong.adoptCorrected({prNumber:9,initialHead:initial,correctedHead:"e".repeat(40)})).rejects.toThrow("Unexpected rehearsal PR identity");
 expect(calls.every(m=>m==="GET")).toBe(true);
});
