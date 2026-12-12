// Safe allowlisted projection of authenticated verification results.
// A missing successful proof is "unconfirmed", never a fabricated host failure.
import {CUTOVER} from "./cutoverPlan.js";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const id=v=>Number.isSafeInteger(v)&&v>0;
const hosts=["github-pages","cloudflare-production"];
export function deploymentEvidence({commit,year,enabled,result,revision,attempt,at}){
 need(sha(commit)&&typeof enabled==="boolean"&&year===(enabled?CUTOVER.targetYear:CUTOVER.previousYear)&&Number.isSafeInteger(revision)&&revision>=0&&id(attempt)&&typeof at==="string"&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString()===at,"Invalid deployment evidence intent");
 const gate={enabled,snapshotSha256:enabled?CUTOVER.snapshot:null};
 const artifacts=[];
 for(const e of result?.evidence??[]){
  need(["production","privacy"].includes(e.kind)&&id(e.runId)&&id(e.runAttempt)&&id(e.artifactId)&&e.workflowSha===commit&&/^sha256:[a-f0-9]{64}$/.test(e.digest??""),"Invalid deployment artifact identity");
  need(!artifacts.some(a=>a.kind===e.kind||a.runId===e.runId||a.artifactId===e.artifactId),"Duplicate deployment evidence");
  artifacts.push({kind:e.kind,runId:e.runId,runAttempt:e.runAttempt,artifactId:e.artifactId,digest:e.digest,workflowSha:commit});
 }
 artifacts.sort((a,b)=>a.kind.localeCompare(b.kind));
 const outcomes={};
 for(const name of hosts){
  const h=result?.hosts?.[name];
  const passed=artifacts.some(e=>e.kind==="production")&&h?.status==="passed"&&h.sha===commit&&h.year===year&&h.postcode?.enabled===enabled&&h.postcode?.snapshotSha256===gate.snapshotSha256;
  outcomes[name]=passed?"verified":"unconfirmed";
 }
 const privacy=artifacts.some(e=>e.kind==="privacy")&&result?.privacy?.status==="passed"&&result.privacy.sha===commit?"verified":"unconfirmed";
 const d=result?.diagnostics;
 let diagnostics;
 if(d){
  const e=d.evidence;
  need(e?.kind==="production"&&id(e.runId)&&id(e.runAttempt)&&id(e.artifactId)&&e.workflowSha===commit&&/^sha256:[a-f0-9]{64}$/.test(e.digest??"")&&!artifacts.some(a=>a.kind==="production"||a.runId===e.runId||a.artifactId===e.artifactId),"Invalid diagnostic artifact");
  need(hosts.every(name=>["checks-passed-in-failed-run","checks-incomplete"].includes(d.hosts?.[name])),"Invalid diagnostic host result");
  diagnostics={hosts:Object.fromEntries(hosts.map(name=>[name,d.hosts[name]])),artifact:{kind:e.kind,runId:e.runId,runAttempt:e.runAttempt,artifactId:e.artifactId,digest:e.digest,workflowSha:commit}};
 }
 return {schemaVersion:1,release:"calendar-2027",revision,attempt,at,commit,year,postcode:gate,hosts:outcomes,privacy,artifacts,...(diagnostics?{diagnostics}:{})};
}
