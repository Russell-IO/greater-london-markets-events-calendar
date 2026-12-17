/** @jest-environment node */
import {readPublishedHistory,publishedEventHistory,publishedSourceHistory,publishedHistoryExport} from "../scripts/evidence/publishedHistory.js";
const index=readPublishedHistory(process.cwd());
test("current published claims reconstruct exact values, previous disputes and consultation records",()=>{
 const acton=publishedEventHistory(index,["actonGeneralMarket"]);
 const hours=acton.currentClaims.find(r=>r.field==="hours");
 expect(hours.status).toBe("supported");
 expect(hours.verification.reviewHistory.some(h=>h.status==="disputed")).toBe(true);
 expect(hours.verification.rationale).toBeTruthy();
 const prior=hours.verification.reviewHistory.flatMap(h=>h.observationIds);
 expect(prior.every(id=>acton.observations.some(o=>o.id===id))).toBe(true);
 expect(acton.currentClaims.find(r=>r.field==="bounds").status).toBe("not-established");
 expect(acton.currentClaims.filter(r=>r.scope==="normal").every(r=>r.verification.scopeBasis==="standing-pattern-not-confirmed-dates")).toBe(true);
 expect(publishedEventHistory(index,["unknown-test-event"])).toBeNull();
});
test("source history keeps exact source identity and separate related observations, including retired claims",()=>{
 const retired=index.rows.find(r=>r.retired);
 const observation=index.observations.find(o=>o.id===retired.observationIds[0]);
 const source=publishedSourceHistory(index,observation.url);
 expect(source).toEqual(publishedSourceHistory(index,observation.sourceId));
 expect(source.retiredClaims).toContainEqual(retired);
 expect(source.observations.every(o=>o.sourceId===observation.sourceId)).toBe(true);
 expect(source.relatedObservations.every(o=>o.sourceId!==observation.sourceId)).toBe(true);
 expect(publishedSourceHistory(index,"https://example.invalid/unknown")).toBeNull();
 const claims=publishedHistoryExport(index,"claims");
 expect(claims.filter(r=>!r.retired)).toHaveLength(index.summary.totalClaims);
 expect(claims.filter(r=>r.retired)).toHaveLength(index.summary.retiredExclusionClaims+index.summary.supersededClaims);
 expect(publishedHistoryExport(index,"outstanding")).toHaveLength(index.summary.outstanding);
 expect(publishedHistoryExport(index,"observations")).toHaveLength(index.summary.observations);
 const links=publishedHistoryExport(index,"source-links");
 expect(links.every(r=>r.sourceId&&r.observationId)).toBe(true);
 expect(links.some(r=>r.previousReviews.length)).toBe(true);
});
