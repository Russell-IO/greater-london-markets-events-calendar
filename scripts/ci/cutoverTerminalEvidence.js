// Read the exact immutable evidence files at a pinned state branch commit.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {STATE_BRANCH} from "./cutoverStore.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
import {isTerminal} from "./cutoverLedger.js";
const root="https://github.com/SachinKainth/greater-london-markets-events-calendar",api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const dir="cutover-state/deployment-evidence";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const id=v=>Number.isSafeInteger(v)&&v>0;
const states=["verified","unconfirmed"];
const diagnosticStates=["checks-passed-in-failed-run","checks-incomplete"];
const validArtifact=(a,commit)=>["production","privacy"].includes(a?.kind)&&id(a.runId)&&id(a.runAttempt)&&id(a.artifactId)&&a.workflowSha===commit&&/^sha256:[a-f0-9]{64}$/.test(a.digest??"");
export function terminalEvidenceLines(ledger,records){
 validatePersistedLedger(ledger);
 need(isTerminal(ledger)&&Array.isArray(records),"Missing terminal evidence context");
 const terminal=ledger.history.find(e=>["succeeded","premerge-failed","rolled-back","rollback-failed","blocked"].includes(e.state));
 const phases=[["Baseline",ledger.baselineSha,ledger.history.find(e=>e.type==="baseline-verified")],["Activation",ledger.activationSha,ledger.history.find(e=>e.type==="activation-merged")],["Rollback",ledger.rollbackSha,ledger.history.find(e=>e.type==="rollback-merged")]];
 const lines=[];
 for(const [label,commit,entry] of phases){
  const failedBaseline=label==="Baseline"&&!entry&&terminal.revision===1;
  if(!failedBaseline&&(!sha(commit)||!entry))continue;
  const boundary=failedBaseline?0:label==="Baseline"?entry.revision-1:entry.revision;
  const matching=records.filter(r=>(failedBaseline?sha(r.commit):r.commit===commit)&&r.revision===boundary&&Date.parse(r.at)<=Date.parse(terminal.at));
  if(failedBaseline&&new Set(matching.map(r=>r.commit)).size>1){lines.push("Baseline diagnostic identity ambiguous; review ledger evidence manually");continue;}
  const selected=matching.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||b.digest.localeCompare(a.digest))[0];
  if(!selected){lines.push(label+" detailed verification: not recorded");continue;}
  lines.push(label+" verification ("+selected.at+"): GitHub Pages "+selected.hosts["github-pages"]+"; Cloudflare "+selected.hosts["cloudflare-production"]+"; privacy "+selected.privacy);
  lines.push(label+" observed commit: "+selected.commit+(failedBaseline?" (attempted, not authorized)":""));
  lines.push(label+" evidence digest: "+selected.digest);
  if(selected.diagnostics){
   const d=selected.diagnostics;
   lines.push(label+" diagnostic-only failed run: GitHub Pages "+d.hosts["github-pages"]+"; Cloudflare "+d.hosts["cloudflare-production"]);
   lines.push(label+" diagnostic artifact: "+root+"/actions/runs/"+d.artifact.runId+" (attempt "+d.artifact.runAttempt+", artifact "+d.artifact.artifactId+")");
  }
  for(const a of selected.artifacts)lines.push(label+" "+a.kind+" evidence: "+root+"/actions/runs/"+a.runId+" (attempt "+a.runAttempt+", artifact "+a.artifactId+")");
 }
 return lines;
}
export function createTerminalEvidenceReader({token,fetchImpl=globalThis.fetch,clock=Date.now}){
 need(typeof token==="string"&&token.length>0,"Missing evidence read credential");
 async function get(path,deadline,optional=false){
  const remaining=deadline-clock();
  need(remaining>0,"Terminal evidence read deadline exhausted");
  const r=await fetchImpl(api+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(Math.min(15000,remaining)),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});
  if(optional&&r.status===404)return null;
  need(r.ok&&!r.headers?.get("link")?.includes('rel="next"'),"Evidence read failed or incomplete");
  return r.json();
 }
 return async function read(){
  const deadline=clock()+30000;
  const ref=await get("/git/ref/heads/"+STATE_BRANCH,deadline);
  need(ref.ref==="refs/heads/"+STATE_BRANCH&&sha(ref.object?.sha),"Untrusted state branch");
  const query="?ref="+ref.object.sha;
  const files=await get("/contents/"+dir+query,deadline,true);
  if(files===null)return [];
  need(Array.isArray(files)&&files.length<=200,"Unexpected evidence listing");
  const records=[];
  for(const f of files){
   need(f.type==="file"&&/^[a-f0-9]{64}\.json$/.test(f.name)&&f.path===dir+"/"+f.name,"Unexpected evidence file");
   const file=await get("/contents/"+f.path+query,deadline);
   need(file.type==="file"&&file.path===f.path&&file.sha===f.sha&&file.encoding==="base64"&&typeof file.content==="string","Evidence identity mismatch");
   const bytes=Buffer.from(file.content,"base64"),digest=createHash("sha256").update(bytes).digest("hex");
   need(bytes.length<=16384&&bytes.length===file.size&&digest+".json"===f.name&&createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")===f.sha,"Evidence integrity mismatch");
   const r=JSON.parse(bytes.toString("utf8"));
   need(r.schemaVersion===1&&r.release==="calendar-2027"&&sha(r.commit)&&Number.isSafeInteger(r.revision)&&r.revision>=0&&id(r.attempt)&&typeof r.at==="string"&&Number.isFinite(Date.parse(r.at))&&new Date(r.at).toISOString()===r.at&&states.includes(r.hosts?.["github-pages"])&&states.includes(r.hosts?.["cloudflare-production"])&&states.includes(r.privacy)&&Array.isArray(r.artifacts)&&r.artifacts.length<=2,"Invalid evidence record");
   need(r.artifacts.every(a=>validArtifact(a,r.commit))&&new Set(r.artifacts.map(a=>a.kind)).size===r.artifacts.length,"Invalid evidence artifact");
   if(r.diagnostics!==undefined){
    const d=r.diagnostics;
    need(d&&diagnosticStates.includes(d.hosts?.["github-pages"])&&diagnosticStates.includes(d.hosts?.["cloudflare-production"])&&d.artifact?.kind==="production"&&validArtifact(d.artifact,r.commit)&&!r.artifacts.some(a=>a.kind==="production"||a.runId===d.artifact.runId||a.artifactId===d.artifact.artifactId),"Invalid diagnostic evidence");
   }
   records.push({commit:r.commit,revision:r.revision,at:r.at,hosts:r.hosts,privacy:r.privacy,artifacts:r.artifacts,...(r.diagnostics?{diagnostics:r.diagnostics}:{}),digest:"sha256:"+digest});
  }
  return records;
 };
}
