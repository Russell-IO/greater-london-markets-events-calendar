/** @jest-environment node */
import {readHistoricalGapInventory} from "../scripts/evidence/historicalGapInventory.js";
const report=readHistoricalGapInventory(process.cwd());
test("historical reconciliation accounts for candidate identities, archived manifests and held fields",()=>{
 const s=report.summary;
 expect(s.candidates).toBe(324);
 expect(s.stagedKeys).toBe(324);
 expect(s.unaccountedCandidates).toBe(0);
 expect(s.stagingKeysNotInInventory).toEqual([]);
 expect(s.newScheduledIds).toEqual([]);
 expect(s.removedScheduledIds).toEqual([]);
 expect(s.indexedVerificationManifests).toBe(51);
 expect(s.importedVerificationManifests).toBe(51);
 expect(s.heldCandidates).toBe(19);
 expect(s.heldFieldSlots).toBe(114);
 expect(s.missingHeldFields).toBe(0);
 expect(s.historicalObservations).toBe(932);
 expect(s.observationMetadataGaps).toBe(0);
 expect(s.unreviewedNarratives).toBe(0);
});
test("negative findings and source-only references remain explicit, without generating fictitious observations",()=>{
 expect(report.sourceOnlyReferences).toHaveLength(4);
 expect(report.sourceOnlyReferences.every(r=>r.observationId===null&&r.sourceId)).toBe(true);
 expect(new Set(report.accessLimitations.map(r=>r.id)).size).toBe(report.accessLimitations.length);
 expect(report.accessLimitations.length).toBeGreaterThan(0);
 expect(report.negativeSectionLeads.length).toBeGreaterThan(0);
 expect(report.negativeSectionLeads.every(r=>r.blobSha&&r.line>0)).toBe(true);
 console.log("HISTORICAL_GAP_CHECKPOINT "+JSON.stringify(report.summary));
 for(const r of report.unimportedVerificationPaths)console.log("HISTORICAL_GAP_UNIMPORTED "+JSON.stringify(r));
 for(const r of report.unresolvedAttribution)console.log("HISTORICAL_GAP_ATTRIBUTION "+JSON.stringify({factId:r.factId,archive:r.archive,pointer:r.pointer,originalProductionIds:r.originalProductionIds,originalCandidateKeys:r.originalCandidateKeys,status:r.status}));
});
