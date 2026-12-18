/** @jest-environment node */
import {readFileSync} from "node:fs";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {createTransactionalMonitoringAppend} from "../scripts/evidence/sourceMonitoringTransactionalAppend.js";
function fixture(){
 const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
 const {sourceId,anchorObservationId}=config.sources[0];
 const anchor={id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 const current=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
 return {current,amendment:{expectedBatches:current,...prepareMonitoringEvidence({config,batches:current,report:{rows:[]},sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00.000Z",result:{kind:"access-refused"}}),accessEvidence:null}};
}
test("acknowledges only committed append and rejects stale replay",async()=>{
 const {current,amendment}=fixture();
 let stored=current;
 const stageAppend=jest.fn(async()=>true);
 const append=createTransactionalMonitoringAppend({transaction:async fn=>{
  const accepted=await fn({readBatches:async()=>stored,stageAppend});
  if(accepted)stored=amendment.batches;
  return accepted;
 }});
 expect(await append(amendment)).toBe(true);
 expect(await append(amendment)).toBe(false);
 expect(stageAppend).toHaveBeenCalledTimes(1);
});
test("does not acknowledge failed commit",async()=>{
 const {current,amendment}=fixture();
 const append=createTransactionalMonitoringAppend({transaction:async fn=>{
  await fn({readBatches:async()=>current,stageAppend:async()=>true});
  return false;
 }});
 expect(await append(amendment)).toBe(false);
});
