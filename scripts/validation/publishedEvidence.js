// Additional structural checks for the current published evidence store.
// Do not retroactively impose modern metadata on incomplete archive records.
import {validDate,validUrl} from "./primitives.js";
const statuses=["supported","disputed","not-established","editorial-classification"];
const text=v=>typeof v==="string"&&v.trim().length>0;

export function validatePublishedObservation(o) {
  if(!o || typeof o!=="object") return "observation object";
  if(!validUrl(o.url)) return "URL";
  if(o.sourceId!=="source:"+o.url) return "source ID";
  if(!validDate(o.consultedOn)) return "consultation date";
  for(const field of ["publicationDate","sourceLastUpdated"]) {
    if(o[field]!==undefined && o[field]!==null && !validDate(o[field])) return field;
    if(o[field] && o[field]>o.consultedOn) return field+" after consultation";
  }
  if(!text(o.id)||!text(o.publisher)||!text(o.role)||!text(o.locator)||!text(o.facts)||!text(o.outcome)) return "required metadata";
  if(o.timePrecision!=="date") return "time precision";
  if(o.monitoring!==undefined||o.outcome.startsWith("monitoring-")||o.id.startsWith("monitoring:")){
    const m=o.monitoring;
    if(m?.accessEvidence!==undefined&&m.accessEvidence!==null){
      const a=m.accessEvidence;
      if(!a||a.sourceId!==o.sourceId||a.url!==o.url||
         a.robotsUrl!==new URL(o.url).origin+"/robots.txt"||
         !Number.isSafeInteger(a.retrievedAt)||a.retrievedAt<0||
         a.retrievedAt>Date.parse(m.consultedAt)||
         typeof a.rawDigest!=="string"||!/^[a-f0-9]{64}$/.test(a.rawDigest)||
         !text(a.product)||!text(a.termsReviewRef)||!text(a.decision)||
         Object.keys(a).some(k=>!["sourceId","url","robotsUrl","retrievedAt","rawDigest","product","termsReviewRef","decision"].includes(k)))
        return "monitoring access evidence";
    }
    const hex=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
    if(m?.robotsCheck!==undefined){
      const c=m.robotsCheck;
      if(!c||c.url!==new URL(o.url).origin+"/robots.txt"||
         !Number.isSafeInteger(c.checkedAt)||c.checkedAt<0||c.checkedAt>Date.parse(m.consultedAt)||
         !["http","access-refused","budget-deferred","network-error","timeout","invalid-response"].includes(c.kind)||
         (c.kind==="http"?(!Number.isInteger(c.status)||c.status<100||c.status>599):c.status!==null)||
         !text(c.reason)||c.reason.length>120||
         (c.rawDigest!==null&&(!hex(c.rawDigest)||c.kind!=="http"||c.status!==200))||
         Object.keys(c).some(k=>!["url","checkedAt","kind","status","reason","rawDigest"].includes(k))||
         (m.accessEvidence&&(c.rawDigest!==m.accessEvidence.rawDigest||c.kind!=="http"||c.status!==200)))
        return "monitoring robots check";
    }
    if(!m||m.schemaVersion!==1||!/^monitoring:[a-f0-9]{64}$/.test(o.id)||
       !text(m.anchorObservationId)||m.anchorObservationId.startsWith("monitoring:")||
       m.editorialStatus!=="not-reviewed"||m.targetYear!==2027||
       typeof m.consultedAt!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(m.consultedAt)||
       !Number.isFinite(Date.parse(m.consultedAt))||m.consultedAt.slice(0,10)!==o.consultedOn||
       !text(m.retrieval)||o.outcome!=="monitoring-"+m.retrieval||
       !text(m.content)||!["not-assessed","not-established","present-in-extraction"].includes(m.targetYearCoverage)||
       m.consultationBasis!==(["access-refused","budget-deferred"].includes(m.retrieval)?"no-source-request":"retrieval-attempt")||
       (m.rawDigest!==null&&!hex(m.rawDigest))||
       (m.priorObservationId!==null&&!/^monitoring:[a-f0-9]{64}$/.test(m.priorObservationId))||
       !Array.isArray(m.candidateClaimKeys)||!m.candidateClaimKeys.every(text)||
       !Array.isArray(m.candidateProductionIds)||!m.candidateProductionIds.every(text)||
       !Array.isArray(m.extractedYears)||!m.extractedYears.every(y=>Number.isInteger(y)&&y>=1900&&y<=9999)||
       !Array.isArray(m.excerpts)||m.excerpts.length>100||!m.excerpts.every(e=>e&&text(e.scope)&&e.scope.length<=250&&text(e.field)&&text(e.value)&&e.value.length<=300&&typeof e.truncated==="boolean")||
       typeof m.excerptsLimited!=="boolean"||
       !m.state||m.state.observationId!==o.id||m.state.sourceId!==o.sourceId||
       m.state.targetYear!==m.targetYear||m.state.consultedAt!==m.consultedAt||
       m.state.retrieval!==m.retrieval||m.state.content!==m.content||m.state.targetYearCoverage!==m.targetYearCoverage||
       (m.review!==null&&(!m.review||m.review.observationId!==o.id||m.review.sourceId!==o.sourceId||
       m.review.targetYear!==m.targetYear||m.review.editorialStatus!=="not-reviewed"||!hex(m.review.dedupKey))))return "monitoring observation metadata";
  }
  return null;
}
export function validateReviewMetadata(c,observations) {
  if(c.reviewedOn!==undefined && !validDate(c.reviewedOn)) return "review date";
  if(c.nextReviewTrigger!==undefined && !text(c.nextReviewTrigger)) return "review trigger";
  if(c.reviewHistory===undefined) return null;
  if(!Array.isArray(c.reviewHistory)) return "review history";
  for(const h of c.reviewHistory) {
    if(!h || !validDate(h.reviewedOn) || !statuses.includes(h.status) ||
      !text(h.rationale) || !Array.isArray(h.observationIds) || !h.observationIds.length ||
      !h.observationIds.every(id=>observations.has(id)) ||
      (c.reviewedOn && h.reviewedOn>c.reviewedOn)) return "historical review";
  }
  return null;
}
