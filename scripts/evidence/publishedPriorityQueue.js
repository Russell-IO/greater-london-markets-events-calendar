// Derive a research queue from live claims, not a frozen gap manifest.
import {publishedMonitoringHandoff} from "./publishedMonitoringHandoff.js";
// Explicit review deferrals are tied to exact keys and editorial review dates.
export function researchState(claim,deferrals,asOf){
 const entry=deferrals.find(d=>d.claimKey===claim.claimKey&&d.reviewedOn===claim.lastEditorialReview);
 return entry&&asOf<entry.revisitOn?"awaiting-evidence":"ready";
}
export function publishedPriorityQueue(inventory,report,batches,{deferrals=[],asOf=new Date().toISOString().slice(0,10)}={}){
 const handoff=publishedMonitoringHandoff(inventory,report,batches);
 const rows=new Map(report.outstanding.map(r=>[r.claimKey,r]));
 const claims=handoff.claims.filter(c=>c.outstanding).map(c=>{
  const row=rows.get(c.claimKey);
  // Month exclusions are effective review leads, not confirmed individual dates.
  const monthStarts=(c.excludedMonths??[]).map(m=>String(inventory.year)+"-"+String(m).padStart(2,"0")+"-01");
  const firstAffectedDate=[c.firstAffectedDate,...monthStarts,...(c.field==="exclusions"?[]:row.dates??[])].filter(Boolean).sort()[0]??null;
  return {...c,researchState:researchState(c,deferrals,asOf),firstAffectedDate,priority:firstAffectedDate?.startsWith(inventory.year+"-01-")?"january":firstAffectedDate?"later-dated":"undated"};
 }).sort((a,b)=>(a.firstAffectedDate??"9999").localeCompare(b.firstAffectedDate??"9999")||a.claimKey.localeCompare(b.claimKey));
 return {year:inventory.year,asOf,summary:{ready:claims.filter(c=>c.researchState==="ready").length,awaitingEvidence:claims.filter(c=>c.researchState==="awaiting-evidence").length,outstanding:claims.length,january:claims.filter(c=>c.priority==="january").length,laterDated:claims.filter(c=>c.priority==="later-dated").length,undated:claims.filter(c=>c.priority==="undated").length},claims};
}
