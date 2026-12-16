/** @jest-environment node */
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims,holidayExclusionImpact} from "../scripts/evidence/publishedClaimAudit.js";
import {publishedMonitoringHandoff} from "../scripts/evidence/publishedMonitoringHandoff.js";
const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
const handoff=publishedMonitoringHandoff(inventory,report,batches);
test("monitoring handoff covers every outstanding live claim and separately tracks supported review triggers",()=>{
 expect(handoff.monitoringIssue).toBe(49);
 expect(handoff.monitoringImplemented).toBe(false);
 expect(handoff.summary.outstandingClaims).toBe(report.summary.outstanding);
 expect(handoff.claims.filter(c=>c.outstanding).map(c=>c.claimKey).sort()).toEqual(report.outstanding.map(c=>c.claimKey).sort());
 expect(handoff.claims.filter(c=>!c.outstanding).length).toBeGreaterThan(0);
 expect(handoff.claims.filter(c=>!c.outstanding).every(c=>c.nextReviewTrigger)).toBe(true);
 expect(handoff.claims.every(c=>!report.retiredExclusions.some(r=>r.productionId===c.productionId&&r.field===c.field))).toBe(true);
});
test("shared operator URLs are deduplicated and effective closure dates are separate from redundant dates",()=>{
 const source=handoff.sources.find(s=>s.url==="https://www.lfm.org.uk/markets-home/");
 expect(source.productionIds.filter(id=>id.startsWith("lfm")).length).toBeGreaterThanOrEqual(16);
 expect(new Set(handoff.sources.map(s=>s.sourceId)).size).toBe(handoff.sources.length);
 const impact=new Map(holidayExclusionImpact().map(r=>[r.productionId,r]));
 for(const c of handoff.claims.filter(c=>c.field==="exclusions")){
  expect(c.effectiveExcludedDates).toEqual(impact.get(c.productionId).active);
  expect(c.redundantExcludedDates).toEqual(impact.get(c.productionId).redundant);
  expect(c.excludedMonths).toEqual(impact.get(c.productionId).months);
 }
 const ealing=handoff.claims.find(c=>c.productionId==="lfmEaling"&&c.field==="exclusions");
 expect(ealing.effectiveExcludedDates).toEqual(["2027-12-25"]);
 expect(ealing.redundantExcludedDates).toEqual([]);
 expect(ealing.nextReviewTrigger).toBeTruthy();
});
test("historical failed retrievals remain visible without changing support status",()=>{
 const barking=handoff.claims.find(c=>c.productionId==="barkingMarket"&&c.field==="recurrence");
 expect(barking.status).toBe("supported");
 expect(barking.outstanding).toBe(false);
 const source=handoff.sources.find(s=>s.url==="https://www.lbbd.gov.uk/leisure-parks-history-and-culture/barking-market");
 expect(source.claimKeys).toContain(barking.claimKey);
 expect(source.observations.some(o=>o.outcome==="page-inaccessible-via-retrieval-tool")).toBe(true);
 expect(handoff.summary.claimsWithoutRecordedTrigger).toBe(handoff.claims.filter(c=>c.nextReviewTrigger===null).length);
});

test("Venn Street keeps supported hours with newer trader terms and historical conflict evidence",()=>{
 const c=handoff.claims.find(c=>c.productionId==="vennStreetMarket"&&c.field==="hours");
 expect(c).toBeDefined();
 expect(c.status).toBe("supported");
 expect(c.outstanding).toBe(false);
 expect(c.nextReviewTrigger).toBeTruthy();
 const s=handoff.sources.find(s=>s.url==="https://www.vennstreetmarket.co.uk/wp-content/uploads/2026/01/Terms-Conditions-2026.pdf");
 expect(s.claimKeys).toContain(c.claimKey);
});

test("missing review triggers are reported without requiring live data to remain incomplete",()=>{
 const row=report.rows.find(r=>r.claimKey===report.outstanding[0].claimKey);
 const fixture={...row,verification:{...row.verification,nextReviewTrigger:null}};
 const result=publishedMonitoringHandoff(inventory,{rows:[fixture]},batches);
 expect(result.claims).toHaveLength(1);
 expect(result.claims[0].nextReviewTrigger).toBeNull();
 expect(result.summary.claimsWithoutRecordedTrigger).toBe(1);
 const complete=publishedMonitoringHandoff(inventory,{rows:[{...fixture,verification:{...fixture.verification,nextReviewTrigger:"Review organiser announcement"}}]},batches);
 expect(complete.summary.claimsWithoutRecordedTrigger).toBe(0);
});
