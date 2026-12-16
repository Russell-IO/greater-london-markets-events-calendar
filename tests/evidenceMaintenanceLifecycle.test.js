/** @jest-environment node */
import {readEvidenceDatabase} from "../scripts/evidence/database.js";
import {readRechecks} from "../scripts/evidence/rechecks.js";
import {readResidualReviews} from "../scripts/evidence/integratedEvidenceAudit.js";
import {reviewHistoryIndex,unifiedEventHistory,unifiedSourceHistory} from "../scripts/evidence/unifiedHistory.js";
import {indexMetadataBatches} from "../scripts/evidence/metadataHistory.js";
import {checkNewAnnualMetadata} from "../scripts/evidence/annualMetadataGate.js";
const root=process.cwd(),db=readEvidenceDatabase(root),batches=readRechecks(root),residual=readResidualReviews(root);
test("synthetic maintenance reuses event and source identity while retaining prior evidence and failed attempts",()=>{
 const before=reviewHistoryIndex(batches,residual),snapshot=JSON.stringify(before);
 const eventId="mcmLondonComicCon",url="https://example.invalid/maintenance-fixture";
 const observation=(id,consultedOn,outcome)=>({id,sourceId:"source:"+url,url,consultedOn,outcome});
 const additions=[
  {year:2027,batch:"synthetic-midyear",observations:[observation("fixture:midyear","2027-06-01","synthetic-test-only"),observation("fixture:outage","2027-06-02","synthetic-access-failure")],claims:[{id:"fixture:claim:2027",productionId:eventId,field:"dates",scope:{year:2027,kind:"date-set",dates:["2027-10-01"]},observationIds:["fixture:midyear"],status:"synthetic-test-only"}]},
  {year:2028,batch:"synthetic-nextyear",observations:[observation("fixture:nextyear","2028-01-01","synthetic-test-only")],claims:[{id:"fixture:claim:2028",productionId:eventId,field:"dates",scope:{year:2028,kind:"date-set",dates:["2028-10-01"]},observationIds:["fixture:nextyear"],status:"synthetic-test-only"}]}
 ];
 const after=reviewHistoryIndex([...batches,...additions],residual);
 const event=unifiedEventHistory(db,after,eventId),source=unifiedSourceHistory([],after,url);
 expect(JSON.stringify(before)).toBe(snapshot);
 expect(before.observations.some(o=>o.id==="fixture:outage")).toBe(false);
 expect(after.observations).toHaveLength(before.observations.length+3);
 expect(after.observations.filter(o=>o.id==="fixture:outage")).toHaveLength(1);
 for(const original of before.observations)expect(after.observations.find(o=>o.id===original.id)).toEqual(original);
 expect(event.laterReviews.filter(r=>r.status==="synthetic-test-only").map(r=>r.scope.year)).toEqual([2027,2028]);
 expect(source.laterObservations.map(o=>o.id)).toEqual(["fixture:midyear","fixture:outage","fixture:nextyear"]);
 expect(event.laterObservations.some(o=>o.id==="fixture:outage")).toBe(false);
 expect(()=>reviewHistoryIndex([...batches,{...additions[0],claims:[{...additions[0].claims[0],observationIds:["missing-fixture"]}]}],residual)).toThrow("Unknown observation");
});
test("synthetic next-year publication cannot reuse a previous year's admission evidence by date or rule alone",()=>{
 const eventId="fixture",location="Fixture venue",source={url:"https://example.invalid/maintenance-fixture",reviewedOn:"2027-06-01",verification:"verified"};
 const admission={status:"free",evidence:source},record={location,admission};
 const rule={eventId,days:{0:{opens:"10:00",closes:"12:00"}}};
 const calendar=year=>({year,individualEvents:[{eventId,date:year+"-03-01",overrides:record}],normalSchedules:[{...rule,overrides:record}]});
 const evidence=year=>({records:[{eventId,date:year+"-03-01",year,location,admission}],annualRuleMetadataRecords:[{eventId,location,admission,scope:{year,section:"normalSchedules",selector:rule}}]});
 const index=(...years)=>indexMetadataBatches(years.map(year=>({path:"synthetic/"+year+".json",data:evidence(year)})));
 expect(checkNewAnnualMetadata({year:2027},calendar(2027),index(2027)).checked).toHaveLength(2);
 expect(checkNewAnnualMetadata(calendar(2027),calendar(2027),[]).failures).toEqual([]);
 expect(checkNewAnnualMetadata({year:2028},calendar(2028),index(2027)).failures).toHaveLength(2);
 expect(checkNewAnnualMetadata({year:2028},calendar(2028),index(2027,2028)).checked).toHaveLength(2);
});
