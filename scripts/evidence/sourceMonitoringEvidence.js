// Prepare an observation-only amendment to the existing canonical evidence
// batches. No file writes, claim promotion, network activity, or new store.
import {classifyObservation,scopedFingerprint} from "./sourceMonitoringDetector.js";
import {validatePublishedObservation} from "../validation/publishedEvidence.js";

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const unique=values=>[...new Set(values)].sort();
const compareTime=(a,b)=>Date.parse(a.monitoring.consultedAt)-Date.parse(b.monitoring.consultedAt);
const excerptLimit=300;
const maxExcerpts=100;

function boundedExcerpts(result){
 const extraction=result.kind==="http"&&result.status===200&&scopedFingerprint(result.extraction)?result.extraction:null;
 if(!extraction)return {extractionScope:null,extractedYears:[],excerpts:[],excerptsLimited:false};
 const excerpts=extraction.facts.slice(0,maxExcerpts).map(({scope,field,value})=>({
  scope,field,value:value.slice(0,excerptLimit),truncated:value.length>excerptLimit
 }));
 return {extractionScope:extraction.scopeKind??"dated",extractedYears:unique(extraction.years).sort((a,b)=>a-b),excerpts,
  excerptsLimited:extraction.facts.length>maxExcerpts||excerpts.some(x=>x.truncated)};
}

function associatedClaims(report,observations,sourceId){
 if(!Array.isArray(report?.rows))throw Error("Missing current audited claim inventory");
 const keys=[],productionIds=[];
 for(const row of report.rows){
  const ids=[...(row.verification?.observationIds??[]),...(row.verification?.reviewHistory??[]).flatMap(h=>h.observationIds??[])];
  if(ids.some(id=>observations.get(id)?.sourceId===sourceId)){
   if(typeof row.claimKey!=="string"||typeof row.productionId!=="string")throw Error("Invalid claim association");
   keys.push(row.claimKey);productionIds.push(row.productionId);
  }
 }
 return {candidateClaimKeys:unique(keys),candidateProductionIds:unique(productionIds)};
}

// result must come from the trusted transport/extractor or a test fixture.
// This function never certifies that a real request happened; callers must
// supply actual timestamps and distinguish requests from access deferrals.
export function prepareMonitoringEvidence({config,batches,report,sourceId,targetYear,consultedAt,result,accessEvidence=null,robotsCheck=null}){
 // The existing published-verification schema is specifically for 2027.
 // Earlier years in a source's extracts are retained as leads, not inserted
 // as 2027 claims. Other evidence partitions require #870 integration.
 if(targetYear!==2027)throw Error("Unsupported canonical evidence year");
 const selected=config?.sources?.filter(s=>s.sourceId===sourceId)??[];
 if(selected.length!==1||selected[0].mode!=="scheduled-candidate")throw Error("Source not selected for monitoring");
 const observations=new Map();
 let batchIndex=-1;
 for(const [index,batch] of batches.entries()){
  if(batch.schemaVersion!==1||batch.year!==targetYear||!Array.isArray(batch.observations))throw Error("Invalid evidence batch");
  for(const o of batch.observations){
   if(observations.has(o.id))throw Error("Duplicate evidence observation");
   observations.set(o.id,o);
   if(o.id===selected[0].anchorObservationId)batchIndex=index;
  }
 }
 const anchor=observations.get(selected[0].anchorObservationId);
 if(!anchor||anchor.sourceId!==sourceId||anchor.monitoring||batchIndex<0||validatePublishedObservation(anchor))throw Error("Missing or mismatched canonical source anchor");
 const history=[...observations.values()].filter(o=>o.sourceId===sourceId&&o.monitoring?.targetYear===targetYear).sort(compareTime);
 let prior=null;
 for(const record of history){
  if(validatePublishedObservation(record)||record.monitoring.priorObservationId!==(prior?.id??null)||
     prior&&compareTime(record,prior)<=0)throw Error("Invalid monitoring observation chain");
  prior=record;
 }
 const sameTime=history.find(o=>Date.parse(o.monitoring.consultedAt)===Date.parse(consultedAt));
 const before=history.filter(o=>Date.parse(o.monitoring.consultedAt)<Date.parse(consultedAt)).at(-1);
 if(!sameTime&&prior!==before&&prior!==null)throw Error("Out-of-order monitoring observation");
 const classified=classifyObservation({sourceId,consultedAt,targetYear,result,previous:before?.monitoring.state??null});
 if(classified.observation.url!==anchor.url)throw Error("Exact source URL mismatch");
 const {observation,review,state}=classified;
 const deferred=["access-refused","budget-deferred"].includes(observation.retrieval);
 const association=associatedClaims(report,observations,sourceId);
 // A replay must retain the original historical associations even if the
 // live claim inventory has since changed. An altered observation is rejected.
 const links=sameTime?{candidateClaimKeys:sameTime.monitoring.candidateClaimKeys,candidateProductionIds:sameTime.monitoring.candidateProductionIds}:association;
 const record={
  id:observation.id,sourceId,url:anchor.url,publisher:anchor.publisher,role:anchor.role,
  consultedOn:observation.consultedOn,timePrecision:"date",publicationDate:null,
  outcome:"monitoring-"+observation.retrieval,
  locator:"Monitoring attempt "+observation.consultedAt+"; anchor "+anchor.id,
  facts:(deferred?"No source request authorized. ":"Automated source observation; not editorially verified. ")+
   "Retrieval: "+observation.retrieval+"; content: "+observation.content+"; target-year coverage: "+observation.targetYearCoverage+".",
  monitoring:{
   schemaVersion:1,anchorObservationId:anchor.id,consultedAt:observation.consultedAt,
   consultationBasis:deferred?"no-source-request":"retrieval-attempt",
   targetYear,priorObservationId:observation.priorObservationId,
   editorialStatus:"not-reviewed",retrieval:observation.retrieval,content:observation.content,
   targetYearCoverage:observation.targetYearCoverage,rawDigest:observation.rawDigest,
   ...boundedExcerpts(result),...links,review,state,
   ...(accessEvidence===null?{}:{accessEvidence:JSON.parse(JSON.stringify(accessEvidence))}),
   ...(robotsCheck===null?{}:{robotsCheck:JSON.parse(JSON.stringify(robotsCheck))})
  }
 };
 const error=validatePublishedObservation(record);
 if(error)throw Error("Invalid monitoring observation: "+error);
 if(sameTime){
  if(!same(sameTime,record))throw Error("Conflicting replay of monitoring observation");
  return {batches,changed:false,batchIndex,observation:sameTime};
 }
 if(observations.has(record.id))throw Error("Conflicting monitoring observation identity");
 const amended=batches.map((b,i)=>i===batchIndex?{...b,observations:[...b.observations,record]}:b);
 return {batches:amended,changed:true,batchIndex,observation:record};
}
