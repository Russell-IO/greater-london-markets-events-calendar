/** @jest-environment node */
import {readFileSync} from "node:fs";
import {readHistoricalGapInventory} from "../scripts/evidence/historicalGapInventory.js";
import {readAtomicReviews} from "../scripts/evidence/atomicReview.js";
const snapshot=JSON.parse(readFileSync("docs/research/evidence/2027/historical-gap-manifest-2026-12-16.json","utf8"));
const key=r=>r.archive+"#L"+r.line;
test("historical snapshot retains exact fact and archive locators with bounded disjoint partitions",()=>{
 const current=readHistoricalGapInventory(process.cwd());
 const facts=new Set(readAtomicReviews(process.cwd()).flatMap(r=>r.facts.map(f=>f.id)));
 const rows=snapshot.attributionRows.map(r=>r.factId);
 const leads=snapshot.negativeSectionLeads.map(key);
 expect(rows).toHaveLength(45);
 expect(leads).toHaveLength(29);
 expect(new Set(rows).size).toBe(rows.length);
 expect(new Set(leads).size).toBe(leads.length);
 expect(rows.every(id=>facts.has(id))).toBe(true);
 expect(current.unresolvedAttribution.every(r=>rows.includes(r.factId))).toBe(true);
 const orderedLeads=leads=>[...leads].sort((a,b)=>key(a).localeCompare(key(b)));
 expect(orderedLeads(snapshot.negativeSectionLeads)).toEqual(orderedLeads(current.negativeSectionLeads));
 for(const [kind,keys] of [["fact-attribution",rows],["archival-negative-section-review",leads]]){
  const partitions=snapshot.partitions.filter(p=>p.kind===kind);
  expect(partitions.flatMap(p=>p.keys)).toEqual(keys);
  expect(partitions.every(p=>p.keys.length>0&&p.keys.length<=25)).toBe(true);
 }
 expect(snapshot.summary.sourceOnlyOrUnresolvedReferences).toBe(4);
 expect(snapshot.summary.recordedAccessLimitations).toBe(103);
 expect(snapshot.summary.unimportedVerificationPaths).toBe(0);
});
