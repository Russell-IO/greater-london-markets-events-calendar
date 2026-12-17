// Audit the live 2027 data through the same resolver used by the public UI.
import {getEventsForDate,getNormalScheduleEvents} from "../../js/core/eventEngine.js";
import {formatDate} from "../../js/core/dateUtils.js";
import {calendarData} from "../../js/data/2027/calendar.js";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {validatePublishedObservation,validateReviewMetadata} from "../validation/publishedEvidence.js";
import {validDate} from "../validation/primitives.js";
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const key=r=>JSON.stringify(canonical([r.productionId,r.scope,r.field,r.value]));
const unique=xs=>[...new Set(xs)].sort();
// Compare the actual resolver with and without date exclusions. The comparison
// includes explicit-date precedence, ordinals, bounds and month exclusions.
export function holidayExclusionImpact(data=calendarData){
 const rows=[];
 for(const rule of data.normalSchedules){
  if(!rule.exclude)continue;
  const scoped={...data,normalSchedules:[rule],monthlyEvents:[],weeklyEvents:[]};
  const active=[],redundant=[];
  for(const key of rule.exclude.dates??[]){
   const date=new Date(key+"T12:00:00");
   const revised={...rule,exclude:{...rule.exclude,dates:rule.exclude.dates.filter(d=>d!==key)}};
   const after={...scoped,normalSchedules:[revised]};
   (same(getNormalScheduleEvents(date,scoped),getNormalScheduleEvents(date,after))?redundant:active).push(key);
  }
  rows.push({productionId:rule.eventId,active,redundant,months:rule.exclude.months??[]});
 }
 return rows;
}
function proveRetiredExclusion(inventory,t){
 const data=inventory.normalContext;
 const rule=data?.normalSchedules.find(r=>r.eventId===t.productionId);
 if(!rule||rule.exclude!==undefined||t.scope!=="normal"||t.field!=="exclusions"||
    !Array.isArray(t.value?.dates)||!t.value.dates.length||t.value.months?.length||
    Object.keys(t.value).some(k=>!["months","dates"].includes(k))||
    !/^\d{4}-\d{2}-\d{2}$/.test(t.reviewedOn)||!t.reason)throw Error("Invalid exclusion retirement "+t.productionId);
 const scoped={...data,normalSchedules:[rule],monthlyEvents:[],weeklyEvents:[]};
 const prior={...scoped,normalSchedules:[{...rule,exclude:t.value}]};
 for(let i=0;i<365;i++){
  const d=new Date(data.year,0,i+1,12);
  if(!same(getNormalScheduleEvents(d,scoped),getNormalScheduleEvents(d,prior)))throw Error("Operative exclusion cannot be retired "+t.productionId);
 }
}
export function publishedClaimInventory(data=calendarData){
 if(data.year!==2027)throw Error("Expected live 2027 calendar");
 const ids=unique([...data.individualEvents,...data.normalSchedules,...data.monthlyEvents,...data.weeklyEvents].map(e=>e.eventId));
 const days=Array.from({length:365},(_,i)=>new Date(2027,0,i+1,12));
 const groups=new Map(),counts={explicit:0,normal:0,legacy:0};
 const add=(productionId,scope,field,value,dates)=>{
  if(value===null||value===undefined||value==="")return;
  const row={productionId,scope,field,value},k=key(row);
  if(!groups.has(k))groups.set(k,{...row,dates:[]});
  groups.get(k).dates.push(...dates);
 };
 for(const id of ids){
  // Isolate one identity, preserving explicit-vs-normal precedence and all overrides.
  const subset={...data,individualEvents:data.individualEvents.filter(e=>e.eventId===id),normalSchedules:data.normalSchedules.filter(e=>e.eventId===id),monthlyEvents:data.monthlyEvents.filter(e=>e.eventId===id),weeklyEvents:data.weeklyEvents.filter(e=>e.eventId===id)};
  const datesByScope={explicit:[],normal:[],legacy:[]};
  for(const date of days){
   const day=formatDate(date),explicit=subset.individualEvents.some(e=>e.date===day);
   const events=getEventsForDate(date,subset);
   for(const e of events){
    const scope=e.scheduleStatus==="normal"?"normal":explicit?"explicit":"legacy";
    counts[scope]++;datesByScope[scope].push(day);
    for(const [field,value] of [["name",e.name],["venue",e.location],["hours",e.time],["visitorLink",e.link],["category",e.category]])add(id,scope,field,value,[day]);
   }
  }
  if(datesByScope.explicit.length)add(id,"explicit","dates",unique(datesByScope.explicit),datesByScope.explicit);
  for(const rule of subset.normalSchedules){
   const dates=datesByScope.normal;
   const pattern={weekdays:Object.keys(rule.days).map(Number).sort((a,b)=>a-b)};
   for(const k of ["ordinal","ordinals","fortnightlyAnchor"])if(rule[k]!==undefined)pattern[k]=rule[k];
   add(id,"normal","recurrence",pattern,dates);
   if(rule.from||rule.until)add(id,"normal","bounds",{from:rule.from??null,until:rule.until??null},dates);
   if(rule.exclude)add(id,"normal","exclusions",rule.exclude,dates);
   if(rule.hoursByDate)add(id,"normal","exceptionHours",rule.hoursByDate,dates);
  }
  // Any reintroduced legacy rule must be audited, never silently ignored.
  for(const rule of [...subset.monthlyEvents,...subset.weeklyEvents])add(id,"legacy","legacyRule",rule,datesByScope.legacy);
 }
 return {year:2027,normalContext:data,identities:ids.length,renderedOccurrences:counts,claims:[...groups.values()].map(r=>({...r,dates:unique(r.dates),claimKey:key(r)})).sort((a,b)=>a.claimKey.localeCompare(b.claimKey))};
}
export function readPublishedChecks(root){
 const folder=join(root,"docs/research/evidence/2027/published-verification");
 return readdirSync(folder).filter(n=>n.endsWith(".json")).sort().map(n=>JSON.parse(readFileSync(join(folder,n),"utf8")));
}
// Deliberate editorial changes are not the same as non-operative exclusion retirements.
// Keep the original check intact; a new active value must have its own exact check.
function collectSupersessions(batches,claims,retirements){
 const entries=new Map();
 const validKey=t=>t&&typeof t.productionId==="string"&&t.productionId.trim()&&
  ["normal","explicit","legacy"].includes(t.scope)&&typeof t.field==="string"&&t.field.trim()&&t.value!==undefined&&t.value!==null;
 for(const b of batches){
  if(b.supersessions!==undefined&&!Array.isArray(b.supersessions))throw Error("Invalid supersessions array");
  for(const t of b.supersessions??[]){
   if(!validKey(t)||!validDate(t.reviewedOn)||typeof t.reason!=="string"||!t.reason.trim()||
      !["changed-value","removed-scope","removed-field"].includes(t.disposition))throw Error("Invalid claim supersession");
   const k=key(t);
   if(claims.has(k)||retirements.has(k)||entries.has(k))throw Error("Duplicate or live claim supersession "+k);
   if(t.disposition==="changed-value"){
    if(!validKey(t.successor)||t.productionId!==t.successor.productionId||t.scope!==t.successor.scope||
       t.field!==t.successor.field)throw Error("Invalid supersession successor "+k);
   }else{
    if(t.successor!==undefined)throw Error("Unexpected successor for removed claim "+k);
    const remains=[...claims.values()].some(r=>r.productionId===t.productionId&&r.scope===t.scope&&
      (t.disposition==="removed-scope"||r.field===t.field));
    if(remains)throw Error("Removed claim scope or field is still active "+k);
    if(t.disposition==="removed-field"&&![...claims.values()].some(r=>r.productionId===t.productionId&&r.scope===t.scope))throw Error("Use removed-scope for absent scope "+k);
   }
   entries.set(k,t);
  }
 }
 for(const [k,t] of entries){
  const seen=new Set([k]);let entry=t;
  while(entry.disposition==="changed-value"){
   const next=key(entry.successor);
   if(seen.has(next))throw Error("Cyclic claim supersession "+k);
   seen.add(next);
   if(claims.has(next))break;
   const historical=entries.get(next);
   if(!historical)throw Error("Dangling claim supersession "+k);
   if(historical.reviewedOn<entry.reviewedOn)throw Error("Out-of-order claim supersession "+k);
   entry=historical;
  }
 }
 return entries;
}
export function auditPublishedClaims(inventory,batches){
 const claims=new Map(inventory.claims.map(r=>[r.claimKey,r])),observations=new Map(),checks=new Map(),retirements=new Map(),retired=new Map();
 for(const b of batches)for(const t of b.retirements??[]){
  const k=key(t);if(retirements.has(k)||claims.has(k))throw Error("Duplicate or live exclusion retirement "+k);
  proveRetiredExclusion(inventory,t);retirements.set(k,t);
 }
 const supersessions=collectSupersessions(batches,claims,retirements),superseded=new Map();
 for(const b of batches){
  if(b.year!==2027||b.schemaVersion!==1)throw Error("Invalid published check schema");
  for(const o of b.observations){
   if(!o.id||observations.has(o.id)||o.sourceId!=="source:"+o.url||!/^https?:\/\//.test(o.url)||!/^\d{4}-\d{2}-\d{2}$/.test(o.consultedOn)||!o.publisher||!o.locator||!o.facts||!o.outcome)throw Error("Invalid published observation "+o.id);
   const metadataError=validatePublishedObservation(o);
   if(metadataError)throw Error("Invalid published observation metadata "+o.id+": "+metadataError);
   observations.set(o.id,o);
  }
  for(const c of b.checks){
   const k=key(c),row=claims.get(k),retirement=retirements.get(k),supersession=supersessions.get(k);
   if((!row&&!retirement&&!supersession)||checks.has(k)||retired.has(k)||superseded.has(k)||!["supported","disputed","not-established","editorial-classification"].includes(c.status)||!c.rationale||!c.observationIds?.length||!c.observationIds.every(id=>observations.has(id)))throw Error("Invalid or stale published check "+k);
   if(retirement){
    if(c.status!=="not-established"||c.scopeBasis!=="standing-pattern-not-confirmed-dates")throw Error("Unexpected historical exclusion disposition "+k);
    retired.set(k,{...retirement,verification:c});continue;
   }
   // Explicit editions must be listed exactly; a normal pattern is not a date confirmation.
   if(c.scope==="explicit"&&(supersession?(!Array.isArray(c.dates)||!c.dates.length||!c.dates.every(d=>validDate(d,2027))||!same(c.dates,unique(c.dates))||(c.field==="dates"&&!same(c.value,c.dates))):!same(c.dates,row.dates)))throw Error("Explicit scope mismatch "+k);
   if(c.scope==="normal"&&c.scopeBasis!=="standing-pattern-not-confirmed-dates")throw Error("Missing normal scope qualification "+k);
   if(c.status==="supported"&&!c.observationIds.every(id=>observations.get(id).outcome==="retrieved-page-text"))throw Error("Unretrieved source used as confirmation "+k);
   if(c.status==="editorial-classification"&&c.field!=="category")throw Error("Not a classification "+k);
   if(supersession){
    if(c.reviewedOn&&c.reviewedOn>supersession.reviewedOn)throw Error("Supersession predates original review "+k);
    superseded.set(k,{...supersession,verification:c});
   }else checks.set(k,c);
  }
 }
 if(retired.size!==retirements.size)throw Error("Exclusion retirement without original review");
 if(superseded.size!==supersessions.size)throw Error("Supersession without original review");
 for(const t of supersessions.values())if(t.disposition==="changed-value"&&claims.has(key(t.successor))&&!checks.has(key(t.successor)))throw Error("Supersession successor without current review "+key(t));
 for(const b of batches)for(const c of b.checks){
  const metadataError=validateReviewMetadata(c,observations);
  if(metadataError)throw Error("Invalid published review metadata "+c.productionId+": "+metadataError);
 }
 const rows=inventory.claims.map(r=>({...r,verification:checks.get(r.claimKey)??null,status:checks.get(r.claimKey)?.status??"unreviewed"}));
 const byStatus={},byField={};
 for(const r of rows){byStatus[r.status]=(byStatus[r.status]??0)+1;byField[r.field]??={};byField[r.field][r.status]=(byField[r.field][r.status]??0)+1;}
 const outstanding=rows.filter(r=>!["supported","editorial-classification"].includes(r.status));
 return {summary:{year:2027,identities:inventory.identities,renderedOccurrences:inventory.renderedOccurrences,totalClaims:rows.length,byStatus,byField,outstanding:outstanding.length,observations:observations.size,retiredExclusionClaims:retired.size,supersededClaims:superseded.size,complete:outstanding.length===0},rows,outstanding,retiredExclusions:[...retired.values()],supersededClaims:[...superseded.values()]};
}
