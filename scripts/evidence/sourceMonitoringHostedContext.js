// Trusted context for a clean, immutable hosted checkout. Never switch refs,
// fetch source URLs, infer permission or accept a precomputed claim report.
import process from "node:process";
import {execFileSync} from "node:child_process";
import {realpathSync} from "node:fs";
import {planMonitoringRun} from "./sourceMonitoringSchedule.js";
import {deriveMonitoringApproval} from "./sourceMonitoringAccess.js";

const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=value=>typeof value==="string"&&/^[a-f0-9]{40}$/.test(value);
const ref=value=>typeof value==="string"&&value.trim().length>0&&value.length<=2048;
const configPath="docs/architecture/source-monitoring-pilot.json";
const reviewsPath="docs/architecture/source-monitoring-clearance.json";
const day=86400000;

export function validateHostedMonitoringClearance(config,clearance){
 need(config?.schemaVersion===1&&typeof config.enabled==="boolean"&&typeof config.approvedForNetwork==="boolean","Invalid monitoring pilot configuration");
 need(clearance?.schemaVersion===1&&Array.isArray(clearance.sourceReviews)&&Object.keys(clearance).sort().join(",")==="schemaVersion,sourceReviews","Invalid monitoring clearance document");
 // Reuse the scheduler's structural validation. No network activity or
 // reservation is authorized by this validation.
 planMonitoringRun({config,sourceReviews:clearance.sourceReviews,ledger:[],runId:"context-validation",runStartedAt:0,now:0});
 for(const review of clearance.sourceReviews){
  need(config.sources.some(s=>s.sourceId===review.sourceId&&s.mode==="scheduled-candidate")&&review.layoutValidated===true&&ref(review.layoutReviewRef),"Invalid source layout clearance");
  const url=review.sourceId.slice(7),robotsUrl=new URL(url).origin+"/robots.txt";
  for(const [kind,target,terms] of [["source",url,review.terms],["robots",robotsUrl,review.robotsTerms]]){
   need(Number.isSafeInteger(terms?.reviewedAt)&&Number.isSafeInteger(terms?.expiresAt)&&terms.expiresAt>terms.reviewedAt&&terms.expiresAt-terms.reviewedAt<=7*day,"Invalid source terms interval");
   const decision=deriveMonitoringApproval({config,sourceId:review.sourceId,url:target,kind,terms,now:terms.reviewedAt});
   need(kind==="robots"?decision.allowed===true:decision.reason==="robots-review-unavailable","Invalid exact-source terms clearance");
  }
 }
 return clearance.sourceReviews;
}

export function createHostedMonitoringContext({root=process.cwd()}={}){
 const cwd=realpathSync(root);
 const run=(program,args,maxBuffer=4*1024*1024)=>{
  try{return execFileSync(program,args,{cwd,encoding:"utf8",timeout:60000,maxBuffer,stdio:["ignore","pipe","pipe"],env:{...process.env,TZ:"UTC"}});}
  catch{throw Error("Hosted monitoring context command failed");}
 };
 const git=(...args)=>run("git",["--no-optional-locks",...args]);
 const assertCheckout=commit=>{
  need(sha(commit)&&git("rev-parse","HEAD").trim()===commit,"Hosted monitoring checkout does not match requested commit");
  need(realpathSync(git("rev-parse","--show-toplevel").trim())===cwd,"Hosted monitoring context requires repository root");
  need(!git("status","--porcelain=v1","--untracked-files=all").trim(),"Hosted monitoring checkout is not clean");
  // Even ignored files in audit input/code directories could affect the
  // filesystem-based report. A hosted invocation uses an isolated checkout.
  need(!git("status","--porcelain=v1","--untracked-files=all","--ignored=matching","--","scripts","js","data","docs/architecture","docs/research/evidence/2027/published-verification").trim(),"Hosted monitoring audit inputs are not clean");
 };
 const json=(commit,path)=>JSON.parse(git("show",commit+":"+path));
 let cached=null;
 return async commitSha=>{
  assertCheckout(commitSha);
  if(cached?.commitSha!==commitSha){
   const config=json(commitSha,configPath);
   const sourceReviews=validateHostedMonitoringClearance(config,json(commitSha,reviewsPath));
   const report=JSON.parse(run(process.execPath,["scripts/evidence/publishedClaimReport.js","--json"],32*1024*1024));
   need(report?.summary?.year===2027&&Array.isArray(report.rows)&&report.rows.length>0&&report.summary.totalClaims===report.rows.length&&report.rows.every(r=>typeof r.claimKey==="string"&&typeof r.productionId==="string")&&new Set(report.rows.map(r=>r.claimKey)).size===report.rows.length,"Invalid authoritative monitoring claim report");
   assertCheckout(commitSha);
   cached={commitSha,config,sourceReviews,report};
  }
  // Consumers cannot mutate the cached snapshot. The publication engine
  // independently verifies main head and reads canonical/pending evidence.
  return structuredClone(cached);
 };
}
