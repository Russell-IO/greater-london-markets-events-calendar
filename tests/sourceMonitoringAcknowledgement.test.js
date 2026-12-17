/** @jest-environment node */
import {readFileSync} from "node:fs";
import {monitorOneSource} from "../scripts/evidence/sourceMonitoringPipeline.js";

const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const now=Date.parse("2026-12-23T12:00:00Z");
const sourceId=config.sources[0].sourceId;
const anchor={id:config.sources[0].anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};

test("failed acknowledgement leaves canonical history unchanged; retry and replay append once",async()=>{
 let stored=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
 let fail=true;
 const appendEvidence=jest.fn(async amendment=>{
  expect(amendment.expectedBatches).toBe(stored);
  if(fail)return false;
  stored=amendment.batches;
  return true;
 });
 const request=jest.fn();
 const run=()=>monitorOneSource({
  config:{...config,enabled:true,approvedForNetwork:true},sourceId,batches:stored,
  report:{rows:[]},runId:"fixture",runStartedAt:now,clock:()=>now,
  readLedger:jest.fn(async()=>[]),withExclusiveLease:jest.fn(),
  persistReservation:jest.fn(),appendEvidence,createResolver:jest.fn(),request
 });
 await expect(run()).rejects.toThrow("append not confirmed");
 expect(stored[0].observations).toEqual([anchor]);
 fail=false;
 const recorded=await run();
 expect(recorded.changed).toBe(true);
 expect(stored[0].observations).toEqual([anchor,recorded.observation]);
 const replay=await run();
 expect(replay.changed).toBe(false);
 expect(replay.observation).toEqual(recorded.observation);
 expect(appendEvidence).toHaveBeenCalledTimes(2);
 expect(request).not.toHaveBeenCalled();
});
