import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {deploymentEvidence} from "../scripts/ci/cutoverDeploymentEvidence.js";
import {createDeploymentEvidenceStore} from "../scripts/ci/cutoverDeploymentEvidenceStore.js";
import {createWatchdogRunReader} from "../scripts/ci/cutoverWatchdogReader.js";
const commit="a".repeat(40),at="2027-01-01T00:00:00.000Z",gate={enabled:false,snapshotSha256:null};
const proof={kind:"production",runId:1,runAttempt:1,artifactId:2,workflowSha:commit,digest:"sha256:"+"b".repeat(64),secret:"never persist"};
const input={commit,year:2026,enabled:false,revision:2,attempt:1,at,result:{hosts:{"github-pages":{status:"passed",sha:commit,year:2026,postcode:gate},"cloudflare-production":{status:"passed",sha:"c".repeat(40),year:2026,postcode:gate}},evidence:[proof],privacy:{status:"passed",sha:commit}}};
test("allowlist exact verified evidence and distinguish unconfirmed hosts and privacy",()=>{
 const r=deploymentEvidence(input);
 expect(r.hosts).toEqual({"github-pages":"verified","cloudflare-production":"unconfirmed"});
 expect(r.privacy).toBe("unconfirmed");
 expect(JSON.stringify(r)).not.toContain("secret");
 expect(()=>deploymentEvidence({...input,result:{evidence:[proof,proof]}})).toThrow("Duplicate");
 expect(()=>deploymentEvidence({...input,result:{evidence:[{...proof,workflowSha:"c".repeat(40)}]}})).toThrow("identity");
});
test("immutable evidence store reconciles lost write and does not repeat PUT",async()=>{
 let file=null,writes=0;
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/contents/")[1].split("?")[0];
  if(opts.method==="GET")return file?{ok:true,json:async()=>file}:{status:404};
  writes++;
  const body=JSON.parse(opts.body),bytes=Buffer.from(body.content,"base64");
  expect(body.branch).toBe("ops/calendar-2027-cutover-state");
  expect(body.sha).toBeUndefined();
  file={type:"file",path,encoding:"base64",content:body.content,size:bytes.length,sha:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")};
  throw Error("lost response");
 };
 const record=createDeploymentEvidenceStore({token:"test",fetchImpl,delay:async()=>{}});
 const a=await record(input),b=await record(input);
 expect(a).toEqual(b);expect(writes).toBe(1);
 file.sha="0".repeat(40);
 await expect(record(input)).rejects.toThrow("readback mismatch");
});
const run={id:7,repository:{id:1187438579},head_repository:{id:1187438579},head_branch:"main",path:".github/workflows/cutover-execution.yml",event:"schedule",created_at:at,status:"completed",conclusion:"failure"};
test("watchdog reads only exact trusted main execution workflow and no raw response",async()=>{
 const fetchImpl=async(url,opts)=>{
  expect(url).toContain("/actions/workflows/cutover-execution.yml/runs?branch=main");
  expect(opts.method).toBe("GET");
  return {ok:true,json:async()=>({total_count:3,workflow_runs:[run,{...run,id:8,head_branch:"test"},{...run,id:9,repository:{id:1}}]})};
 };
 expect(await createWatchdogRunReader({token:"test",fetchImpl})()).toEqual([{id:7,created_at:at,status:"completed",conclusion:"failure"}]);
});
test("watchdog rejects partial evidence",async()=>{
 const fetchImpl=async()=>({ok:true,json:async()=>({total_count:2,workflow_runs:[run]})});
 await expect(createWatchdogRunReader({token:"test",fetchImpl})()).rejects.toThrow("Incomplete");
});

test("failed production diagnostics are sanitized and cannot certify either host",()=>{
 const diagnostic={hosts:{"github-pages":"checks-passed-in-failed-run","cloudflare-production":"checks-incomplete"},evidence:proof};
 const privacy={...proof,kind:"privacy",runId:3,artifactId:4};
 const result={hosts:input.result.hosts,privacy:input.result.privacy,evidence:[privacy],diagnostics:diagnostic};
 const r=deploymentEvidence({...input,result});
 expect(r.hosts).toEqual({"github-pages":"unconfirmed","cloudflare-production":"unconfirmed"});
 expect(r.privacy).toBe("verified");
 expect(r.diagnostics.hosts).toEqual(diagnostic.hosts);
 expect(r.diagnostics.artifact).not.toHaveProperty("secret");
 expect(()=>deploymentEvidence({...input,result:{...result,evidence:[proof]}})).toThrow("Invalid diagnostic artifact");
 expect(()=>deploymentEvidence({...input,result:{...result,diagnostics:{...diagnostic,hosts:{}}}})).toThrow("Invalid diagnostic host result");
 expect(()=>deploymentEvidence({...input,result:{...result,diagnostics:{...diagnostic,evidence:{...proof,workflowSha:"c".repeat(40)}}}})).toThrow("Invalid diagnostic artifact");
});
