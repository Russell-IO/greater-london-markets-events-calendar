import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {createArtifactReader} from "../scripts/ci/cutoverArtifactReader.js";
const sha="a".repeat(40),repoId=1187438579,runId=17;
const start="2027-01-01T00:00:00Z",created="2027-01-01T00:01:00Z",end="2027-01-01T00:02:00Z";
const request={kind:"production",runId,workflowSha:sha,notBefore:start,now:new Date(end)};
const origin="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
function archive(member){
 return execFileSync("python3",["-c","import io,sys,zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:z.writestr(sys.argv[1],'{\"ok\":true}')\nsys.stdout.buffer.write(b.getvalue())",member]);
}
function fixture(mode="valid"){
 const bytes=archive(mode==="bad-member"?"../report.json":"report.json");
 const digest="sha256:"+createHash("sha256").update(bytes).digest("hex");
 const calls=[];let runReads=0;
 const run={id:runId,repository:{id:repoId},head_repository:{id:repoId},head_sha:sha,head_branch:"main",path:".github/workflows/verify-hosted-staged-calendar.yml",event:mode==="failed-diagnostic"?"workflow_dispatch":"push",actor:{id:42},display_title:"cutover-verification:"+"b".repeat(64),status:"completed",conclusion:mode==="failed-diagnostic"?"failure":"success",run_attempt:1,run_started_at:start,updated_at:end};
 const a={id:23,name:"hosted-staged-calendar",expired:false,size_in_bytes:bytes.length,digest,created_at:created,expires_at:"2027-01-15T00:00:00Z",workflow_run:{id:runId,repository_id:repoId,head_repository_id:repoId,head_branch:"main",head_sha:sha}};
 const fetchImpl=async(url,options)=>{
  calls.push({url,options});
  const reply=(data,status=200,location=null)=>({ok:status===200,status,headers:{get:k=>k==="location"?location:null},json:async()=>data});
  if(url===origin+"/actions/runs/17"){runReads++;return reply({...run,...(mode==="wrong-workflow"?{path:".github/workflows/other.yml"}:{}),...(mode==="rerun"&&runReads>1?{run_attempt:2}:{}),...(mode==="stale"?{run_started_at:"2026-12-31T00:00:00Z"}:{})});}
  if(url.includes("/attempts/1/jobs"))return reply({total_count:1,jobs:[{name:"verify",run_id:runId,status:"completed",conclusion:mode==="skipped"?"skipped":mode==="failed-diagnostic"?"failure":"success"}]});
  if(url.includes("/runs/17/artifacts"))return reply({total_count:1,artifacts:[{...a,...(mode==="wrong-digest"?{digest:"sha256:"+"0".repeat(64)}:{}),...(mode==="wrong-repo"?{workflow_run:{...a.workflow_run,repository_id:1}}:{}),...(mode==="expired"?{expired:true}:{})}]});
  if(url.endsWith("/artifacts/23/zip"))return reply(null,302,mode==="bad-redirect"?"https://evil.example/report":"https://artifact-test.blob.core.windows.net/report?sig=private");
  let finished=false;
  return {ok:true,status:200,body:{getReader:()=>({read:async()=>finished?{done:true}:(finished=true,{done:false,value:bytes}),cancel:async()=>{}})}};
 };
 return {reader:createArtifactReader({token:"test-token",fetchImpl}),calls,digest};
}
test("authenticate exact successful workflow and digest, parse only expected archive member",async()=>{
 const {reader,calls,digest}=fixture();
 expect(await reader.read(request)).toMatchObject({report:{ok:true},evidence:{runId,runAttempt:1,artifactId:23,digest,workflowSha:sha}});
 expect(calls.every(c=>c.options.method==="GET")).toBe(true);
 const storage=calls.find(c=>c.url.includes(".blob.core.windows.net"));
 expect(storage.options.headers).toEqual({});
 expect(storage.options.redirect).toBe("error");
 expect(calls.filter(c=>c.url===origin+"/actions/runs/17")).toHaveLength(2);
});
test.each([
 ["wrong-workflow","Untrusted"],["stale","not fresh"],["skipped","job not successful"],["wrong-repo","Invalid report artifact identity"],["expired","Invalid report artifact identity"],["bad-redirect","Unexpected artifact storage host"],["wrong-digest","digest or size mismatch"],["bad-member","Invalid single-member evidence archive"],["rerun","run changed"]
])("reject %s evidence",async(mode,message)=>{
 const {reader}=fixture(mode);await expect(reader.read(request)).rejects.toThrow(message);
});
test("reject invalid input before requests",async()=>{
 const {reader,calls}=fixture();await expect(reader.read({...request,workflowSha:"short"})).rejects.toThrow("Invalid artifact request identity");expect(calls).toHaveLength(0);
});

test("accept exact dispatch run in same whole second, reject genuinely older runs",async()=>{
 const {reader}=fixture();
 await expect(reader.read({...request,notBefore:"2027-01-01T00:00:00.076Z"})).resolves.toMatchObject({report:{ok:true}});
 await expect(reader.read({...request,notBefore:"2027-01-01T00:00:01.000Z"})).rejects.toThrow("started before dispatch second");
});

test("failed diagnostic artifact requires exact actor/correlation and cannot pass strict reader",async()=>{
 const {reader}=fixture("failed-diagnostic");
 await expect(reader.read(request)).rejects.toThrow("Untrusted");
 await expect(reader.readFailedProduction({...request,actorId:43,requestId:"b".repeat(64)})).rejects.toThrow("Untrusted");
 await expect(reader.readFailedProduction({...request,actorId:42,requestId:"c".repeat(64)})).rejects.toThrow("Untrusted");
 expect(await reader.readFailedProduction({...request,actorId:42,requestId:"b".repeat(64)})).toMatchObject({diagnosticOnly:true,report:{ok:true}});
});
