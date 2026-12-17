/** @jest-environment node */
import {publishedClaimInventory,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";
import {indexPublishedHistory,publishedEventHistory,publishedSourceHistory,publishedHistoryExport} from "../scripts/evidence/publishedHistory.js";
const id="ruislipDuckPondMarket";
const makeData=(close="15:00",explicit=true,exclude={months:[1]})=>({
 year:2027,individualEvents:explicit?[{eventId:id,date:"2027-01-17"}]:[],
 monthlyEvents:[],weeklyEvents:[],normalSchedules:[{eventId:id,days:{0:{opens:"10:00",closes:close}},ordinals:[1,3],...(exclude?{exclude}:{})}]
});
const obs=(id,outcome="retrieved-page-text")=>({id,sourceId:"source:https://example.invalid/"+id,url:"https://example.invalid/"+id,publisher:"Synthetic test fixture",role:"primary-organiser",consultedOn:"2026-12-17",timePrecision:"date",outcome,locator:"Synthetic example",facts:"Test-only evidence, not a real event claim."});
const keyFields=({productionId,scope,field,value})=>({productionId,scope,field,value});
const check=(row,id)=>({...keyFields(row),...(row.scope==="normal"?{scopeBasis:"standing-pattern-not-confirmed-dates"}:row.scope==="explicit"?{dates:row.dates}:{}),status:row.field==="category"?"editorial-classification":"supported",observationIds:[id],rationale:"Synthetic test review",reviewedOn:"2026-12-17"});
const disposition=(row,kind,successor)=>({...keyFields(row),disposition:kind,reviewedOn:"2026-12-17",reason:"Synthetic editorial change, not cancellation evidence",...(successor?{successor:keyFields(successor)}:{})});
const fixture=()=>{
 const prior=publishedClaimInventory(makeData()),current=publishedClaimInventory(makeData("16:00",false,{dates:["2027-01-03"]}));
 const oldHours=prior.claims.find(r=>r.scope==="normal"&&r.field==="hours");
 const newHours=current.claims.find(r=>r.scope==="normal"&&r.field==="hours");
 const oldExclusion=prior.claims.find(r=>r.field==="exclusions");
 const newExclusion=current.claims.find(r=>r.field==="exclusions");
 const removed=prior.claims.filter(r=>r.scope==="explicit");
 const historical=[check(oldHours,"old"),check(oldExclusion,"old"),...removed.map(r=>check(r,"old"))];
 historical[1].status="not-established";
 return {current,prior,oldHours,newHours,oldExclusion,newExclusion,removed,batch:{
 schemaVersion:1,year:2027,observations:[obs("old"),obs("new")],
 checks:[...current.claims.map(r=>check(r,"new")),...historical],
 supersessions:[disposition(oldHours,"changed-value",newHours),disposition(oldExclusion,"changed-value",newExclusion),...removed.map(r=>disposition(r,"removed-scope"))]
 }};
};
test("changed hours, narrowed operative exclusion and removed explicit scope preserve exact historical reviews",()=>{
 const f=fixture(),report=auditPublishedClaims(f.current,[f.batch]);
 expect(report.summary.complete).toBe(true);
 expect(report.summary.totalClaims).toBe(f.current.claims.length);
 expect(report.summary.supersededClaims).toBe(2+f.removed.length);
 expect(report.summary.retiredExclusionClaims).toBe(0);
 expect(report.rows.find(r=>r.field==="hours").value).toBe("10:00–16:00");
 expect(report.supersededClaims.find(r=>r.field==="hours"&&r.scope==="normal").verification.value).toBe("10:00–15:00");
 expect(report.supersededClaims.find(r=>r.field==="exclusions").verification.status).toBe("not-established");
 expect(report.rows.find(r=>r.field==="exclusions").value).toEqual({dates:["2027-01-03"]});
 expect(report.rows.some(r=>r.scope==="explicit")).toBe(false);
 const index=indexPublishedHistory(f.current,[f.batch]),history=publishedEventHistory(index,[id]);
 expect(history.currentClaims).toHaveLength(f.current.claims.length);
 expect(history.retiredClaims).toHaveLength(2+f.removed.length);
 expect(publishedSourceHistory(index,"https://example.invalid/old").retiredClaims).toHaveLength(2+f.removed.length);
 expect(publishedHistoryExport(index,"outstanding")).toEqual([]);
 expect(publishedHistoryExport(index,"claims")).toHaveLength(f.current.claims.length+2+f.removed.length);
});
test("removed operative field is historical, not a non-operative retirement or a current verified claim",()=>{
 const old=publishedClaimInventory(makeData("15:00",false)),current=publishedClaimInventory(makeData("15:00",false,null));
 const exclusion=old.claims.find(r=>r.field==="exclusions");
 const original={...check(exclusion,"old"),status:"not-established"};
 const report=auditPublishedClaims(current,[{year:2027,schemaVersion:1,observations:[obs("old"),obs("new")],checks:[...current.claims.map(r=>check(r,"new")),original],supersessions:[disposition(exclusion,"removed-field")]}]);
 expect(report.rows.some(r=>r.field==="exclusions")).toBe(false);
 expect(report.supersededClaims[0].verification).toEqual(original);
 expect(report.retiredExclusions).toEqual([]);
});
test("a successor may itself be superseded; only the final current value enters verification totals",()=>{
 const f=fixture(),middle={...keyFields(f.oldHours),value:"10:00–15:30"};
 f.batch.supersessions[0].successor=middle;
 f.batch.supersessions.push(disposition(middle,"changed-value",f.newHours));
 f.batch.checks.push(check(middle,"old"));
 const report=auditPublishedClaims(f.current,[f.batch]);
 expect(report.summary.supersededClaims).toBe(3+f.removed.length);
 expect(report.rows.find(r=>r.field==="hours").value).toBe("10:00–16:00");
});
test.each([
 ["live",f=>f.batch.supersessions.push(disposition(f.newHours,"removed-field")),"live claim supersession"],
 ["duplicate",f=>f.batch.supersessions.push(f.batch.supersessions[0]),"Duplicate or live"],
 ["dangling",f=>f.batch.supersessions[0].successor.value="missing","Dangling"],
 ["cycle",f=>f.batch.supersessions[0].successor=keyFields(f.oldHours),"Cyclic"],
 ["wrong identity",f=>f.batch.supersessions[0].successor.productionId="wrong","Invalid supersession successor"],
 ["false scope removal",f=>{delete f.batch.supersessions[0].successor;f.batch.supersessions[0].disposition="removed-scope";},"still active"],
 ["false field removal",f=>{delete f.batch.supersessions[0].successor;f.batch.supersessions[0].disposition="removed-field";},"still active"],
 ["missing original",f=>f.batch.checks=f.batch.checks.filter(c=>c.value!==f.oldHours.value),"without original review"],
 ["missing current review",f=>f.batch.checks=f.batch.checks.filter(c=>c.value!==f.newHours.value),"without current review"],
 ["undeclared stale",f=>f.batch.supersessions.shift(),"stale"],
 ["failed retrieval",f=>f.batch.observations[1].outcome="blocked","Unretrieved source"],
 ["invalid historical scope",f=>f.batch.checks.find(c=>c.scope==="explicit").dates=[],"Explicit scope mismatch"],
 ["invalid date",f=>f.batch.supersessions[0].reviewedOn="2026-02-30","Invalid claim supersession"]
])("rejects %s",(name,mutate,message)=>{
 const f=fixture();mutate(f);
 expect(()=>auditPublishedClaims(f.current,[f.batch])).toThrow(message);
});
test("a replacement remains outstanding when its own evidence is inconclusive",()=>{
 const f=fixture(),successor=f.batch.checks.find(c=>c.value===f.newHours.value);
 successor.status="not-established";
 const report=auditPublishedClaims(f.current,[f.batch]);
 expect(report.summary.complete).toBe(false);
 expect(report.outstanding.map(r=>r.value)).toEqual([f.newHours.value]);
});
