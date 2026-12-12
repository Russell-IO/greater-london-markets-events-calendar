// Read-only authenticated workflow artifact reader. Never pass the API token to
// the signed storage redirect, execute archive content, or extract archive paths.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
const repo="SachinKainth/greater-london-markets-events-calendar",repoId=1187438579;
const api="https://api.github.com/repos/"+repo;
const limit=256*1024;
const specs={
 production:{path:"verify-hosted-staged-calendar.yml",name:"hosted-staged-calendar",member:"report.json",events:["push","workflow_dispatch"],job:"verify"},
 privacy:{path:"cloudflare-build-config-audit.yml",name:"cloudflare-build-config-audit",member:"cloudflare-config-audit.json",events:["workflow_run","workflow_dispatch"],job:"inspect"},
 preview:{path:"hosted-static-postcode-preview.yml",name:"hosted-static-postcode-preview",member:"hosted-static-postcode-preview.json",events:["workflow_dispatch"],job:"verify"}
};
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const id=x=>Number.isSafeInteger(x)&&x>0;
const need=(ok,message)=>{if(!ok)throw new Error(message);};
const date=x=>typeof x==="string"?Date.parse(x):NaN;
function unzipReport(bytes,member){
 // Standard library parser, bounded single member, no filesystem extraction.
 const script="import io,json,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\na=z.infolist()\nassert len(a)==1 and a[0].filename==sys.argv[1] and a[0].file_size<=262144 and not a[0].is_dir()\nwith z.open(a[0]) as f: b=f.read(262145)\nassert len(b)<=262144\nprint(json.dumps(json.loads(b)))";
 try{return JSON.parse(execFileSync("python3",["-c",script,member],{input:bytes,maxBuffer:limit*2,timeout:5000,stdio:["pipe","pipe","pipe"]}).toString("utf8"));}
 catch{throw new Error("Invalid single-member evidence archive");}
}
export function createArtifactReader({token,fetchImpl=globalThis.fetch}){
 need(typeof token==="string"&&token.length>0,"Missing Actions read credential");
 async function request(url,authenticated,redirect="error"){
  try{return await fetchImpl(url,{method:"GET",redirect,signal:AbortSignal.timeout(20000),headers:authenticated?{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"}:{}});}
  catch{throw new Error("Artifact request failed");}
 }
 async function json(path){
  const r=await request(api+path,true);
  need(r.ok,"Artifact metadata HTTP "+r.status);
  need(!r.headers?.get("link")?.includes('rel="next"'),"Artifact metadata pagination exceeds bound");
  try{return await r.json();}catch{throw new Error("Invalid artifact metadata");}
 }
 async function readArtifact({kind,runId,workflowSha,notBefore,now=new Date(),actorId,requestId},diagnostic=false){
  if(diagnostic)need(kind==="production"&&id(actorId)&&typeof requestId==="string"&&/^[a-f0-9]{64}$/.test(requestId),"Invalid diagnostic identity");
  const conclusion=diagnostic?"failure":"success";
  const correlationMatches=run=>!diagnostic||(run.event==="workflow_dispatch"&&run.actor?.id===actorId&&run.display_title==="cutover-verification:"+requestId);
  const spec=specs[kind];
  need(spec&&id(runId)&&sha(workflowSha)&&Number.isFinite(date(notBefore))&&now instanceof Date&&Number.isFinite(now.getTime())&&date(notBefore)<=now.getTime(),"Invalid artifact request identity");
  const run=await json("/actions/runs/"+runId);
  need(run.id===runId&&run.repository?.id===repoId&&run.head_repository?.id===repoId&&run.head_sha===workflowSha&&run.head_branch==="main"&&run.path===".github/workflows/"+spec.path&&spec.events.includes(run.event)&&run.status==="completed"&&run.conclusion===conclusion&&correlationMatches(run)&&id(run.run_attempt),"Untrusted or unsuccessful evidence workflow");
  // Compare whole-second timestamps. Preserve the exact run/commit/attempt
  // checks, and distinguish malformed, stale and future metadata in diagnostics.
  const earliest=Math.floor(date(notBefore)/1000)*1000;
  const started=date(run.run_started_at),updated=date(run.updated_at);
  need(Number.isFinite(started)&&Number.isFinite(updated),"Invalid evidence workflow timestamps");
  need(started>=earliest,"Evidence workflow not fresh: started before dispatch second");
  need(updated>=started,"Evidence workflow not fresh: completion precedes start");
  need(updated<=now.getTime(),"Evidence workflow not fresh: completion is in the future");
  const jobs=await json("/actions/runs/"+runId+"/attempts/"+run.run_attempt+"/jobs?per_page=100");
  need(Array.isArray(jobs.jobs)&&jobs.total_count===jobs.jobs.length,"Incomplete artifact job evidence");
  const matches=jobs.jobs.filter(j=>j.name===spec.job);
  need(matches.length===1&&matches[0].run_id===runId&&matches[0].status==="completed"&&matches[0].conclusion===conclusion,"Artifact job not successful");
  const list=await json("/actions/runs/"+runId+"/artifacts?per_page=100");
  need(Array.isArray(list.artifacts)&&list.total_count===list.artifacts.length,"Incomplete artifact list");
  const found=list.artifacts.filter(a=>a.name===spec.name);
  need(found.length===1,"Missing or ambiguous report artifact");
  const a=found[0],w=a.workflow_run;
  need(id(a.id)&&a.expired===false&&w?.id===runId&&w.repository_id===repoId&&w.head_repository_id===repoId&&w.head_sha===workflowSha&&w.head_branch==="main"&&/^sha256:[a-f0-9]{64}$/.test(a.digest??"")&&Number.isSafeInteger(a.size_in_bytes)&&a.size_in_bytes>0&&a.size_in_bytes<=limit,"Invalid report artifact identity");
  need(date(a.created_at)>=date(run.run_started_at)&&date(a.created_at)<=now.getTime()&&date(a.expires_at)>now.getTime(),"Report artifact expired or stale");
  const redirect=await request(api+"/actions/artifacts/"+a.id+"/zip",true,"manual");
  need(redirect.status===302,"Expected signed artifact redirect");
  let url;
  try{url=new URL(redirect.headers.get("location"));}catch{throw new Error("Invalid artifact redirect");}
  need(url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&!url.hash&&(/^[a-z0-9-]+\.blob\.core\.windows\.net$/.test(url.hostname)||/^[a-z0-9-]+\.actions\.githubusercontent\.com$/.test(url.hostname)),"Unexpected artifact storage host");
  const download=await request(url.href,false);
  need(download.ok&&download.body,"Artifact download failed");
  const chunks=[];let length=0;
  const reader=download.body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;need(length<=limit,"Artifact exceeds size bound");chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  const bytes=Buffer.concat(chunks);
  need(bytes.length===a.size_in_bytes&&"sha256:"+createHash("sha256").update(bytes).digest("hex")===a.digest,"Artifact digest or size mismatch");
  const report=unzipReport(bytes,spec.member);
  // A rerun or replacement during collection cannot silently reuse older evidence.
  const latest=await json("/actions/runs/"+runId);
  need(latest.run_attempt===run.run_attempt&&latest.head_sha===workflowSha&&latest.status==="completed"&&latest.conclusion===conclusion&&correlationMatches(latest),"Evidence run changed during download");
  return {report,evidence:{kind,runId,runAttempt:run.run_attempt,artifactId:a.id,digest:a.digest,workflowSha,createdAt:a.created_at},...(diagnostic?{diagnosticOnly:true}:{})};
 }
 return {read:ticket=>readArtifact(ticket),readFailedProduction:ticket=>readArtifact(ticket,true)};
}
