/** @jest-environment node */
import {readFileSync} from "node:fs";
import {monitorOneSource} from "../scripts/evidence/sourceMonitoringPipeline.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const now=Date.parse("2026-12-23T12:00:00Z"),sourceId=config.sources[0].sourceId;
const anchor={id:config.sources[0].anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
const batches=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]}];
const setup=()=>({config:{...config,enabled:true,approvedForNetwork:true},sourceId,batches,report:{rows:[]},runId:"fixture",runStartedAt:now,clock:()=>now,readLedger:jest.fn(async()=>[]),withExclusiveLease:jest.fn(),persistReservation:jest.fn(),appendEvidence:jest.fn(async()=>true),createResolver:jest.fn(),request:jest.fn()});
test("disabled pilot performs no network or persistence",async()=>{
 const input=setup();
 expect(await monitorOneSource({...input,config})).toEqual({status:"skipped",reason:"disabled"});
 expect(input.readLedger).not.toHaveBeenCalled();
 expect(input.appendEvidence).not.toHaveBeenCalled();
});
test("missing terms records deferral without DNS or HTTP",async()=>{
 const input=setup();
 const result=await monitorOneSource(input);
 expect(result.status).toBe("recorded");
 expect(result.observation.monitoring.consultationBasis).toBe("no-source-request");
 expect(input.createResolver).not.toHaveBeenCalled();
 expect(input.request).not.toHaveBeenCalled();
 expect(input.appendEvidence).toHaveBeenCalledTimes(1);
 expect(batches[0].observations).toHaveLength(1);
});
test("unconfirmed append never reports success",async()=>{
 const input=setup();
 input.appendEvidence.mockResolvedValue(false);
 await expect(monitorOneSource(input)).rejects.toThrow("append not confirmed");
});
