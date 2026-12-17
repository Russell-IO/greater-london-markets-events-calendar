// Query exact current published claims and their prior review evidence. No new source retrieval.
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "./publishedClaimAudit.js";
const unique=values=>[...new Set(values)].sort();
const evidenceIds=v=>unique([...(v?.observationIds??[]),...(v?.reviewHistory??[]).flatMap(h=>h.observationIds??[])]);
export function indexPublishedHistory(inventory,batches){
 const report=auditPublishedClaims(inventory,batches);
 const observations=batches.flatMap(b=>b.observations);
 const enrich=(r,retired=false)=>({...r,retired,observationIds:evidenceIds(r.verification)});
 const rows=[...report.rows.map(r=>enrich(r)),...report.retiredExclusions.map(r=>enrich(r,true)),...report.supersededClaims.map(r=>enrich(r,true))];
 return {year:inventory.year,summary:report.summary,rows,observations};
}
export function readPublishedHistory(root){
 return indexPublishedHistory(publishedClaimInventory(),readPublishedChecks(root));
}
function result(index,rows,observations){
 return {year:index.year,currentClaims:rows.filter(r=>!r.retired),retiredClaims:rows.filter(r=>r.retired),observations,
 note:"Exact current values and stored review history; normal schedules are standing patterns, not confirmed individual openings. Historical decisions and source-specific references are not independent recertification."};
}
export function publishedEventHistory(index,ids){
 const keys=new Set(ids),rows=index.rows.filter(r=>keys.has(r.productionId));
 if(!rows.length)return null;
 const linked=new Set(rows.flatMap(r=>r.observationIds));
 return result(index,rows,index.observations.filter(o=>linked.has(o.id)));
}
export function publishedSourceHistory(index,source){
 const sourceId=source.startsWith("source:")?source:"source:"+source;
 const matching=index.observations.filter(o=>o.sourceId===sourceId),ids=new Set(matching.map(o=>o.id));
 if(!matching.length)return null;
 const rows=index.rows.filter(r=>r.observationIds.some(id=>ids.has(id)));
 // Related source observations are not attributed to the queried URL.
 const linked=new Set(rows.flatMap(r=>r.observationIds));
 return {...result(index,rows,matching),sourceId,relatedObservations:index.observations.filter(o=>linked.has(o.id)&&o.sourceId!==sourceId)};
}
export function publishedHistoryExport(index,kind){
 if(kind==="claims")return index.rows;
 if(kind==="outstanding")return index.rows.filter(r=>!r.retired&&!["supported","editorial-classification"].includes(r.status));
 if(kind==="observations")return index.observations;
 if(kind==="source-links"){
  const observations=new Map(index.observations.map(o=>[o.id,o]));
  return index.rows.flatMap(r=>r.observationIds.map(id=>({productionId:r.productionId,scope:r.scope,field:r.field,value:r.value,retired:r.retired,observationId:id,sourceId:observations.get(id).sourceId,currentReview:(r.verification?.observationIds??[]).includes(id),previousReviews:(r.verification?.reviewHistory??[]).filter(h=>h.observationIds.includes(id)).map(h=>({reviewedOn:h.reviewedOn,status:h.status}))})));
 }
 throw Error("Unknown published history export "+kind);
}
