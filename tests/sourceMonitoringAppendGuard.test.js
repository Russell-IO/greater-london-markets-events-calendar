/** @jest-environment node */
import {readFileSync} from "node:fs";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {validateMonitoringAppend} from "../scripts/evidence/sourceMonitoringAppendGuard.js";
function fixture(){
 const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
 const {sourceId,anchorObservationId}=config.sources[0];
 const anchor={id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 const current=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
 const amendment={expectedBatches:current,...prepareMonitoringEvidence({config,batches:current,report:{rows:[]},sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00.000Z",result:{kind:"access-refused"}})};
 return {current,amendment};
}
test("accepts exactly one valid append without modifying history",()=>{
 const {current,amendment}=fixture();
 expect(validateMonitoringAppend(current,amendment)).toBe(true);
 expect(current[0].observations).toHaveLength(1);
});
test("rejects stale snapshots and repeated appends",()=>{
 const {current,amendment}=fixture();
 expect(validateMonitoringAppend(amendment.batches,amendment)).toBe(false);
 expect(validateMonitoringAppend(current,{...amendment,expectedBatches:[]})).toBe(false);
});
test("rejects deletion or mutation of existing evidence and checks",()=>{
 const {current,amendment}=fixture();
 for(const batch of [
  {...amendment.batches[0],observations:[amendment.observation]},
  {...amendment.batches[0],observations:[{...current[0].observations[0],facts:"changed"},amendment.observation]},
  {...amendment.batches[0],checks:[{unexpected:true}]}
 ]){
  expect(validateMonitoringAppend(current,{...amendment,batches:[batch]})).toBe(false);
 }
});
test("rejects invalid observation and invalid batch index",()=>{
 const {current,amendment}=fixture();
 expect(validateMonitoringAppend(current,{...amendment,batchIndex:1})).toBe(false);
 expect(validateMonitoringAppend(current,{...amendment,observation:{...amendment.observation,monitoring:null}})).toBe(false);
});
