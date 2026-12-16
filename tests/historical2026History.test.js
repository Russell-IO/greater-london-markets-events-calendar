/** @jest-environment node */
import {readHistorical2026,historical2026Event,historical2026Source} from "../scripts/evidence/historical2026History.js";
const index=readHistorical2026(process.cwd());
test("historical schedule and link records are queryable without duplicating source identities",()=>{
 expect(index.sources).toHaveLength(27);
 expect(index.observations).toHaveLength(29);
 expect(index.claims).toHaveLength(45);
 expect(index.decisions).toHaveLength(40);
 expect(index.candidates).toHaveLength(7);
 const event=historical2026Event(index,"duckPondChristmas");
 expect(event.claims.some(c=>c.relation==="contradicts")).toBe(true);
 expect(event.observations.some(o=>o.sourceId===null&&o.consultation.value===null)).toBe(true);
 expect(event.decisions.filter(d=>d.field==="hours")).toHaveLength(2);
 expect(event.observations.every(o=>o.origin.archive.blobSha)).toBe(true);
 const flowers=historical2026Event(index,"flowers");
 expect(flowers.linkMismatches[0].requestedUrl).toBeNull();
 expect(flowers.linkCounts[0].count).toBe(11);
 expect(historical2026Event(index,"station-house-wreath-workshop").candidates[0].status).toBe("excluded");
 expect(historical2026Event(index,"not-a-known-event")).toBeNull();
});
test("exact source queries preserve conflicting claims and separate link decisions",()=>{
 const url="https://chiswickflowermarket.com/calendar/";
 const source=historical2026Source(index,url);
 expect(source).toEqual(historical2026Source(index,"source:"+url));
 expect(source.source.records.length).toBeGreaterThan(1);
 expect(source.linkDecisions).toHaveLength(1);
 expect(source.observations.every(o=>o.sourceId==="source:"+url)).toBe(true);
 expect(historical2026Source(index,"https://example.invalid/unknown")).toBeNull();
 const venue=historical2026Source(index,"https://chiswickhouseandgardens.org.uk/event/duck-pond-festive-market/");
 expect(venue.claims.some(c=>c.relation==="contradicts")).toBe(true);
 expect(venue.decisions.some(d=>d.selectedValue.closes==="15:00")).toBe(true);
});
