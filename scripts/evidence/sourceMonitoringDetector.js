// Offline classification of bounded, already retrieved source results.
// No network, calendar edits, or verification promotions. A later adapter must
// enforce retrieval permissions and provide scoped, versioned extraction.
import {createHash} from "node:crypto";

const digest=value=>createHash("sha256").update(value).digest("hex");
const hex=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const isoDay=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const fields=new Set(["date","hours","venue","admission","status","schedule","policy","name","access"]);
const normalize=value=>value.normalize("NFC").replace(/\s+/gu," ").trim();
const compare=(a,b)=>a<b?-1:a>b?1:0;

function sourceUrl(id){
 if(typeof id!=="string"||!id.startsWith("source:"))throw Error("Invalid source identity");
 const url=new URL(id.slice(7));
 if(url.protocol!=="https:"||url.username||url.password||url.hash)throw Error("Invalid source URL");
 return url.href;
}

export function pilotDisposition(config,sourceId,asOf){
 if(!isoDay(asOf))throw Error("Invalid review date");
 const matches=config.sources.filter(s=>s.sourceId===sourceId);
 if(matches.length!==1)return "not-in-pilot";
 const source=matches[0];
 if(source.mode!=="scheduled-candidate")return "manual-only";
 if(!isoDay(source.notBefore)||asOf<source.notBefore)return "deferred";
 if(config.enabled!==true||config.approvedForNetwork!==true)return "disabled";
 // This is selection only, not permission to fetch: robots, destination
 // validation, and shared request limits remain mandatory adapter gates.
 return "candidate-requires-access-check";
}

function retrievalClass(result){
 if(result.kind==="timeout")return "timeout";
 if(result.kind==="network-error")return "network-error";
 if(result.kind==="invalid-response")return "invalid-response";
 if(result.kind==="access-refused")return "access-refused";
 if(result.kind==="budget-deferred")return "budget-deferred";
 if(result.kind!=="http"||!Number.isInteger(result.status)||result.status<100||result.status>599)throw Error("Invalid retrieval result");
 if(result.status===304)return "not-modified";
 if(result.status>=300&&result.status<400)return "redirect";
 if(result.status===403||result.status===401)return "blocked";
 if(result.status===404||result.status===410)return "not-found";
 if(result.status===429)return "throttled";
 if(result.status>=500)return "server-error";
 return result.status===200?"success":"invalid-response";
}

// An extractor supplies only selected event-bearing fields, not whole HTML.
// No generic HTML-to-text normalization or heuristic removal of digits/dates.
export function scopedFingerprint(extraction){
 if(!extraction||extraction.quality!=="complete"||typeof extraction.version!=="string"||!extraction.version.trim()||extraction.version.length>100||!Array.isArray(extraction.facts)||!extraction.facts.length||extraction.facts.length>1000||!Array.isArray(extraction.years)||!extraction.years.every(y=>Number.isInteger(y)&&y>=1900&&y<=9999))return null;
 const scopeKind=extraction.scopeKind??"dated";
 if(!["dated","standing","multi-year-listing"].includes(scopeKind)||(scopeKind==="standing"?extraction.years.length!==0:extraction.years.length===0))return null;
 const facts=[];
 for(const fact of extraction.facts){
  if(!fact||!fields.has(fact.field)||typeof fact.scope!=="string"||!fact.scope.trim()||fact.scope.length>250||typeof fact.value!=="string"||!fact.value.trim()||fact.value.length>4000)return null;
  if(scopeKind==="standing"&&(fact.field!=="policy"||!["acton-standing:","westminster-standing:"].some(prefix=>fact.scope.startsWith(prefix))))return null;
  if(scopeKind==="multi-year-listing"&&!/^ruislip-listing:(?:upcoming|archive):\d{4}-\d{2}-\d{2}:/.test(fact.scope))return null;
  facts.push([normalize(fact.scope),fact.field,normalize(fact.value)]);
 }
 // Preserve conflicting values but ignore ordering and duplicate identical rows.
 const rows=[...new Set(facts.map(x=>JSON.stringify(x)))].sort(compare);
 const years=[...new Set(extraction.years)].sort((a,b)=>a-b);
 return {version:extraction.version,scopeKind,years,digest:digest(JSON.stringify({scopeKind,years,rows}))};
}

export function classifyObservation({sourceId,consultedAt,targetYear,result,previous=null}){
 const url=sourceUrl(sourceId);
 if(typeof consultedAt!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(consultedAt)||!isoDay(consultedAt.slice(0,10))||!Number.isFinite(Date.parse(consultedAt)))throw Error("Invalid consultation timestamp");
 if(!Number.isInteger(targetYear)||targetYear<1900||targetYear>9999)throw Error("Invalid target year");
 if(previous&&(previous.sourceId!==sourceId||previous.targetYear!==targetYear||Date.parse(previous.consultedAt)>=Date.parse(consultedAt)||!Number.isFinite(Date.parse(previous.consultedAt))))throw Error("Previous observation scope or chronology mismatch");
 const retrieval=retrievalClass(result);
 const rawDigest=retrieval==="success"&&hex(result.rawDigest)?result.rawDigest:null;
 let baseline=previous?.baseline??null;
 let content="not-assessed";
 let finding=null;
 let targetYearCoverage="not-assessed";
 const deferred=["access-refused","budget-deferred"].includes(retrieval);
 const failure=!["success","not-modified"].includes(retrieval)&&!deferred;
 const consecutiveFailures=failure?(previous?.retrieval===retrieval?(previous.consecutiveFailures??0)+1:1):deferred?(previous?.consecutiveFailures??0):0;
 if(retrieval==="success"){
  const fp=rawDigest?scopedFingerprint(result.extraction):null;
  if(!fp){content="parser-uncertain";finding="parser-uncertain";}
  else if(fp.scopeKind==="dated"&&!fp.years.includes(targetYear)){
   targetYearCoverage="not-established";
   content="target-year-not-established";finding="target-year-not-established";
  }else if(!baseline||baseline.version!==fp.version||(baseline.scopeKind??"dated")!==fp.scopeKind){
   targetYearCoverage=fp.years.includes(targetYear)?"present-in-extraction":"not-established";
   content=baseline?"extractor-version-changed":"baseline-established";
   finding=baseline?"extractor-version-changed":null;
   baseline={...fp,rawDigest};
  }else{
   targetYearCoverage=fp.years.includes(targetYear)?"present-in-extraction":"not-established";
   content=baseline.digest===fp.digest?"unchanged":"changed";
   if(content==="changed")finding="meaningful-change";
   baseline={...fp,rawDigest};
  }
 }else if(retrieval==="not-modified"){
  // Only a response tied to the actual prior validated representation is usable.
  if(baseline&&hex(result.conditionalBaselineDigest)&&result.conditionalBaselineDigest===baseline.rawDigest){
   content="unchanged";
   targetYearCoverage=baseline.years.includes(targetYear)?"present-in-extraction":"not-established";
  }
  else{content="parser-uncertain";finding="unusable-not-modified";}
 }else if(retrieval==="redirect"){
  finding="redirect";
 }else if(retrieval==="blocked"||retrieval==="not-found"||consecutiveFailures>=2){
  if(failure)finding=retrieval;
 }
 if(!finding&&["success","not-modified"].includes(retrieval)&&previous?.consecutiveFailures>0&&["unchanged","changed","baseline-established","extractor-version-changed"].includes(content))finding="recovery";
 const state={sourceId,targetYear,consultedAt,retrieval,content,targetYearCoverage,baseline,consecutiveFailures};
 const id="monitoring:"+digest(JSON.stringify([sourceId,targetYear,consultedAt,retrieval,rawDigest,content,baseline?.digest??null]));
 const observation={id,sourceId,url,consultedAt,consultedOn:consultedAt.slice(0,10),targetYear,retrieval,content,targetYearCoverage,rawDigest,extractionVersion:result.extraction?.version??null,priorObservationId:previous?.observationId??null,editorialStatus:"not-reviewed"};
 const review=finding?{kind:finding,sourceId,targetYear,targetYearCoverage,observationId:id,editorialStatus:"not-reviewed",dedupKey:digest(JSON.stringify([sourceId,targetYear,finding,baseline?.version??null,baseline?.digest??null]))}:null;
 return {observation,review,state:{...state,observationId:id}};
}
