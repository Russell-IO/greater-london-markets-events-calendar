// Read-only scheduling plan. Never creates a request reservation or grants
// network permission. The actual runner must recheck fresh state and access.
import {pilotDisposition} from "./sourceMonitoringDetector.js";
import {deriveMonitoringApproval} from "./sourceMonitoringAccess.js";
import {preflightMonitoringRequest,validBudget} from "./sourceMonitoringRequestPolicy.js";
import {checkedRows} from "./sourceMonitoringLedger.js";

const day=86400000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const need=(ok,message)=>{if(!ok)throw Error(message);};
const validDay=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;

export function planMonitoringRun({config,ledger,sourceReviews=[],runId,runStartedAt,now}){
 const b=config?.budget;
 need(validBudget(b)&&Array.isArray(config.sources)&&Number.isSafeInteger(now)&&now>=0&&now<=8640000000000000&&
  Number.isSafeInteger(runStartedAt)&&runStartedAt>=0&&runStartedAt<=now&&typeof runId==="string"&&runId.trim()&&runId.length<=200,"Invalid monitoring plan context");
 checkedRows(ledger);
 need(ledger.every(row=>row.at<=now),"Future request reservation");
 const sources=config.sources;
 need(sources.every(s=>s&&typeof s.sourceId==="string"&&s.sourceId.startsWith("source:https://")&&validDay(s.notBefore)&&
  (s.mode==="manual-only"?s.intervalDays===null:s.mode==="scheduled-candidate"&&Number.isSafeInteger(s.intervalDays)&&s.intervalDays>=1&&s.intervalDays<=365))&&
  new Set(sources.map(s=>s.sourceId)).size===sources.length,"Invalid monitoring source schedule");
 need(sources.filter(s=>s.mode==="scheduled-candidate").length<=b.maxScheduledSources,"Scheduled source limit exceeded");
 need(Array.isArray(sourceReviews)&&sourceReviews.every(s=>s&&sources.some(x=>x.sourceId===s.sourceId))&&
  new Set(sourceReviews.map(s=>s.sourceId)).size===sourceReviews.length,"Invalid source review input");
 const reviews=new Map(sourceReviews.map(s=>[s.sourceId,s]));
 const asOf=new Date(now).toISOString().slice(0,10);
 const rolling=ledger.filter(row=>now-row.at<day);
 const runUsed=ledger.filter(row=>row.runId===runId).length;
 let slots=Math.max(0,Math.min(b.maxRequestsPerRun-runUsed,b.maxRequestsPerRolling24Hours-rolling.length));
 const plannedHosts=new Map(),selected=[],decisions=[];
 const candidates=sources.map(source=>{
  // A charged reservation counts even if the worker crashed or only robots
  // was attempted. Deferrals without a charge never move the cadence.
  const last=ledger.filter(row=>row.sourceId===source.sourceId).at(-1)?.at??null;
  const dueAt=Math.max(Date.parse(source.notBefore),last===null?0:last+(source.intervalDays??0)*day);
  return {source,dueAt,last};
 }).sort((a,b)=>a.dueAt-b.dueAt||cmp(a.source.sourceId,b.source.sourceId));
 for(const {source,dueAt,last} of candidates){
  const sourceId=source.sourceId;
  let reason=pilotDisposition(config,sourceId,asOf);
  const decision={sourceId,dueAt,lastReservationAt:last,reason};
  decisions.push(decision);
  if(reason!=="candidate-requires-access-check")continue;
  if(now<dueAt){decision.reason="not-due";continue;}
  const review=reviews.get(sourceId);
  // Trusted caller supplies explicit #989 layout clearance; never infer it
  // from a terms record, successful fixture, or source selection.
  if(review?.layoutValidated!==true||typeof review.layoutReviewRef!=="string"||!review.layoutReviewRef.trim()||review.layoutReviewRef.length>2048){
   decision.reason="layout-review-unavailable";continue;
  }
  const url=sourceId.slice(7),robotsUrl=new URL(url).origin+"/robots.txt";
  const terms=deriveMonitoringApproval({config,sourceId,url,kind:"source",terms:review.terms,robots:null,now});
  const robots=deriveMonitoringApproval({config,sourceId,url:robotsUrl,kind:"robots",terms:review.robotsTerms,now});
  if(terms.reason!=="robots-review-unavailable"||!robots.allowed){decision.reason="terms-not-approved";continue;}
  const preflight=preflightMonitoringRequest({config,sourceId,url:robotsUrl,kind:"robots",approvals:[robots.approval],ledger,runId,runStartedAt,now});
  if(!preflight.allowed){decision.reason=preflight.reason;continue;}
  const host=preflight.request.hostname;
  const hostUsed=rolling.filter(row=>row.hostname===host).length+(plannedHosts.get(host)??0);
  // Budget two single-hop requests per source. No speculative extra capacity,
  // and no same-host pair in this plan. Actual transport reserves each request.
  if(slots<2||hostUsed+2>b.maxRequestsPerHostPerRolling24Hours){decision.reason="request-budget";continue;}
  if(plannedHosts.has(host)){decision.reason="host-spacing";continue;}
  const earliestSource=now+b.minHostSpacingSeconds*1000;
  if(earliestSource>=Math.min(runStartedAt+b.maxRunMinutes*60000,review.terms.expiresAt,review.robotsTerms.expiresAt)){
   decision.reason="insufficient-window";continue;
  }
  slots-=2;plannedHosts.set(host,2);selected.push(sourceId);decision.reason="selected";
 }
 return {runId,plannedAt:now,selected,estimatedRequests:selected.length*2,decisions};
}
