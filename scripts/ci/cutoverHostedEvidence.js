// Normalize independently retrieved, authenticated workflow artifacts.
// Caller must verify artifact/run identity, digest and freshness before invoking.
import {CUTOVER} from "./cutoverPlan.js";
import {hostedStaticPreviewTarget} from "../metadata/hostedStaticPreviewTarget.js";
const sha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
const hosts={
 "github-pages":"https://sachinkainth.github.io/greater-london-markets-events-calendar/",
 "cloudflare-production":"https://greater-london-markets-events-calendar.sachinkainth.workers.dev/"
};
const privatePaths=["README.md","scripts/metadata/stage_public_site.py","docs/architecture/postcode-published-lock.json"];
const privateStatus=s=>[403,404,410].includes(s);
function twoViewports(rows){
 return Array.isArray(rows)&&rows.length===2&&rows.map(x=>x.viewport).sort().join(",")==="desktop,mobile";
}
function countsOk(counts){
 return ["initialCount","boroughCount","quarterCount","freeCount"].every(k=>Number.isSafeInteger(counts?.[k])&&counts[k]>=0)&&
 counts.initialCount>0&&counts.initialCount>=counts.boroughCount&&counts.boroughCount>=counts.quarterCount&&counts.quarterCount>=counts.freeCount;
}
function expected({commit,year,enabled}){
 need(sha(commit)&&typeof enabled==="boolean"&&year===(enabled?CUTOVER.targetYear:CUTOVER.previousYear),"Invalid expected release identity");
 return {sha:commit,year,postcode:{enabled,snapshotSha256:enabled?CUTOVER.snapshot:null}};
}
function productionIdentity(report,input){
 const target=expected(input);
 need(report?.schemaVersion===2&&report.expectedProduction?.sha===target.sha&&report.expectedProduction.year===target.year&&
 report.expectedProduction.postcode?.enabled===target.postcode.enabled&&report.expectedProduction.postcode?.snapshotSha256===target.postcode.snapshotSha256,"Strict production identity absent or incorrect");
 need(Array.isArray(report.hosts)&&report.hosts.length===2,"Missing or unexpected hosts");
 return target;
}
function normalizeHost(report,target,name,url){
  const rows=report.hosts.filter(x=>x.name===name);
  need(rows.length===1,"Missing or duplicate canonical host");
  const h=rows[0];
  need(h.url===url&&h.requireStaged===true&&h.diagnostic!==true&&h.expectedSha===target.sha&&h.build?.sha===target.sha&&h.year===target.year&&h.staged===true&&Array.isArray(h.errors)&&h.errors.length===0,"Production host verification incomplete");
  need(privatePaths.every(path=>Array.isArray(h.excluded)&&h.excluded.some(x=>x.path===path&&privateStatus(x.status))),"Private asset exclusion unverified");
  need(target.postcode.enabled?h.snapshotStatus===200:privateStatus(h.snapshotStatus),"Snapshot exposure mismatch");
  need(twoViewports(h.browsers)&&h.browsers.every(x=>x.publicGate===(target.postcode.enabled?"enabled":"disabled")&&x.postcodeRequests===(target.postcode.enabled?2:0)&&(!target.postcode.enabled||countsOk(x.counts))),"Production browser evidence incomplete");
  return {status:"passed",...target};
}
export function normalizeProduction(report,input){
 const target=productionIdentity(report,input);
 return Object.fromEntries(Object.entries(hosts).map(([name,url])=>[name,normalizeHost(report,target,name,url)]));
}
// Diagnostic status is deliberately not the controller\'s authoritative host proof.
export function diagnoseProduction(report,input){
 const target=productionIdentity(report,input);
 return Object.fromEntries(Object.entries(hosts).map(([name,url])=>{
  try{normalizeHost(report,target,name,url);return [name,"checks-passed-in-failed-run"];}
  catch{return [name,"checks-incomplete"];}
 }));
}
export function normalizePrivacy(report,commit){
 need(sha(commit)&&report?.schemaVersion===1&&report.status==="success"&&report.expectedProductionSha===commit&&report.observedProductionSha===commit&&report.productionPrivacyGatePassed===true&&report.repositoryMatches===true&&report.productionBranchIsMain===true&&report.currentWorkerSettingsRead===true&&report.currentWorkerLogpush===false&&report.currentWorkerTailConsumerCount===0,"Exact production privacy evidence incomplete");
 return {status:"passed",sha:commit};
}
export function normalizePreview(report,input){
 const target=expected(input),mode=input.enabled?"enabled":"disabled";
 const wanted=hostedStaticPreviewTarget(input.url,target.sha,mode);
 need(report?.schemaVersion===1&&report.target?.url===wanted.url&&report.target.sha===wanted.sha&&report.target.mode===mode&&report.expectedSnapshot===CUTOVER.snapshot,"Preview identity or snapshot mismatch");
 need(twoViewports(report.cases)&&report.cases.every(x=>x.status==="passed"&&x.observedBuildSha===target.sha&&x.year===target.year&&x.httpStatus===200&&x.finalOrigin===new URL(wanted.url).origin&&privatePaths.every(p=>privateStatus(x.publicPathStatus?.[p]))&&(!input.enabled||(x.staticRequests===2&&countsOk(x.counts)))),"Preview browser evidence incomplete");
 return {status:"passed",sha:target.sha,year:target.year,enabled:target.postcode.enabled,snapshotSha256:target.postcode.snapshotSha256};
}
