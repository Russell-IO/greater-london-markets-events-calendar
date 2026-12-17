/** @jest-environment node */
import {readFileSync} from "node:fs";
import {readPublishedChecks} from "../scripts/evidence/publishedClaimAudit.js";

test("disabled monitoring pilot uses exact canonical evidence anchors and bounded source selection",()=>{
 const pilot=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
 const obs=new Map(readPublishedChecks(process.cwd()).flatMap(b=>b.observations).map(o=>[o.id,o]));
 expect(pilot.enabled).toBe(false);
 expect(pilot.approvedForNetwork).toBe(false);
 expect(pilot.sources).toHaveLength(9);
 expect(new Set(pilot.sources.map(s=>s.sourceId)).size).toBe(9);
 const scheduled=pilot.sources.filter(s=>s.mode==="scheduled-candidate");
 expect(scheduled).toHaveLength(pilot.budget.maxScheduledSources);
 expect(pilot.budget.maxRequestsPerRolling24Hours).toBe(12);
 for(const s of pilot.sources){
  const anchor=obs.get(s.anchorObservationId);
  expect(anchor).toBeDefined();
  expect(anchor.sourceId).toBe(s.sourceId);
  expect(s.sourceId).toBe("source:"+anchor.url);
  expect(s.notBefore).toBe("2026-12-23");
  if(s.mode==="manual-only")expect(s.intervalDays).toBeNull();
  else{
   expect(s.mode).toBe("scheduled-candidate");
   expect(s.intervalDays).toBeGreaterThanOrEqual(7);
   expect(anchor.outcome).toBe("retrieved-page-text");
  }
 }
});
