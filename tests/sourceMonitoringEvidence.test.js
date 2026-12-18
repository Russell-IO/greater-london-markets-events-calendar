/** @jest-environment node */
import {readFileSync} from "node:fs";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {validatePublishedObservation} from "../scripts/validation/publishedEvidence.js";
import {auditPublishedClaims,publishedClaimInventory,readPublishedChecks} from "../scripts/evidence/publishedClaimAudit.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const sourceId=config.sources[0].sourceId;
const anchorId=config.sources[0].anchorObservationId;
const anchor={id:anchorId,sourceId,url:sourceId.slice(7),publisher:"Borough Market",role:"primary-operator",consultedOn:"2026-12-16",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"fixture",facts:"synthetic anchor"};
const claim={claimKey:"synthetic-key",productionId:"boroughMarket",status:"supported",verification:{observationIds:[anchorId]}};
const batches=[{schemaVersion:1,year:2027,observations:[anchor],checks:[{status:"supported",observationIds:[anchorId]}]},{schemaVersion:1,year:2027,observations:[],checks:[]}];
const report={rows:[claim]};
const result={kind:"http",status:200,rawDigest:"a".repeat(64),body:"must not persist body",extraction:{quality:"complete",version:"fixture-v1",years:[2027],facts:[{scope:"edition",field:"hours",value:"10:00–15:00"}]}};
const args={config,batches,report,sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00Z",result};
const prepare=overrides=>prepareMonitoringEvidence({...args,...overrides});
test("append only to canonical anchor batch, preserve checks and provenance",()=>{
 const out=prepare();
 expect(out.changed).toBe(true);
 expect(out.batchIndex).toBe(0);
 expect(out.batches[0].checks).toBe(batches[0].checks);
 expect(out.batches[1]).toBe(batches[1]);
 expect(batches[0].observations).toEqual([anchor]);
 expect(out.observation).toMatchObject({sourceId,publisher:anchor.publisher,role:anchor.role,outcome:"monitoring-success",publicationDate:null,consultedOn:"2026-12-23"});
 expect(out.observation.monitoring).toMatchObject({anchorObservationId:anchorId,editorialStatus:"not-reviewed",candidateClaimKeys:[claim.claimKey],candidateProductionIds:[claim.productionId],consultationBasis:"retrieval-attempt",extractedYears:[2027]});
 expect(JSON.stringify(out.observation)).not.toContain(result.body);
 expect(validatePublishedObservation(out.observation)).toBeNull();
 expect(validatePublishedObservation({...out.observation,outcome:"retrieved-page-text"})).toBe("monitoring observation metadata");
});
test("replay is idempotent, different observation at same time rejected; history append only",()=>{
 const first=prepare();
 const replay=prepare({batches:first.batches});
 expect(replay.changed).toBe(false);
 expect(replay.batches).toBe(first.batches);
 expect(()=>prepare({batches:first.batches,result:{...result,rawDigest:"b".repeat(64)}})).toThrow("Conflicting replay");
 const next=prepare({batches:first.batches,consultedAt:"2026-12-24T12:00:00Z",result:{...result,extraction:{...result.extraction,facts:[{scope:"edition",field:"hours",value:"11:00–15:00"}]}}});
 expect(next.observation.monitoring.priorObservationId).toBe(first.observation.id);
 expect(next.observation.monitoring.review.kind).toBe("meaningful-change");
 expect(next.batches[0].observations[1]).toEqual(first.observation);
 expect(()=>prepare({batches:next.batches,consultedAt:"2026-12-23T13:00:00Z"})).toThrow("Out-of-order");
});
test("failures and deferrals are distinct; no inferred source facts",()=>{
 const first=prepare();
 const failure=prepare({batches:first.batches,consultedAt:"2026-12-24T12:00:00Z",result:{kind:"http",status:404}});
 expect(failure.observation.outcome).toBe("monitoring-not-found");
 expect(failure.observation.monitoring.excerpts).toEqual([]);
 expect(failure.observation.monitoring.state.baseline).toEqual(first.observation.monitoring.state.baseline);
 const deferred=prepare({batches:failure.batches,consultedAt:"2026-12-25T12:00:00Z",result:{kind:"budget-deferred"}});
 expect(deferred.observation.monitoring.consultationBasis).toBe("no-source-request");
 expect(deferred.observation.facts).toContain("No source request authorized");
});
test("historical extracts retained as bounded leads, not selected claims",()=>{
 const long="x".repeat(301);
 const out=prepare({result:{...result,extraction:{...result.extraction,years:[2025,2026],facts:[{scope:"archive",field:"schedule",value:long}]}}});
 expect(out.observation.monitoring.extractedYears).toEqual([2025,2026]);
 expect(out.observation.monitoring.excerpts[0]).toMatchObject({value:long.slice(0,300),truncated:true});
 expect(out.observation.monitoring.excerptsLimited).toBe(true);
 expect(out.observation.monitoring.targetYearCoverage).toBe("not-established");
 expect(out.batches[0].checks).toBe(batches[0].checks);
});
test("reject unknown source, manual source, missing anchor and unsupported year",()=>{
 expect(()=>prepare({targetYear:2028})).toThrow("Unsupported canonical evidence year");
 expect(()=>prepare({sourceId:"source:https://example.test"})).toThrow("Source not selected");
 expect(()=>prepare({sourceId:config.sources.find(s=>s.mode==="manual-only").sourceId})).toThrow("Source not selected");
 expect(()=>prepare({batches:[batches[1]]})).toThrow("Missing or mismatched canonical source anchor");
});
test("real 2027 audit totals and every selected claim remain unchanged after synthetic append",()=>{
 const inventory=publishedClaimInventory();
 const original=readPublishedChecks(process.cwd());
 const before=auditPublishedClaims(inventory,original);
 const amendment=prepare({batches:original,report:before});
 const after=auditPublishedClaims(inventory,amendment.batches);
 expect(after.rows).toEqual(before.rows);
 expect(after.summary).toEqual({...before.summary,observations:before.summary.observations+1});
 const bad=amendment.batches.map(b=>({...b,checks:b.checks.map(c=>c.status==="supported"?{...c,observationIds:[...c.observationIds,amendment.observation.id]}:c)}));
 expect(()=>auditPublishedClaims(inventory,bad)).toThrow();
});
