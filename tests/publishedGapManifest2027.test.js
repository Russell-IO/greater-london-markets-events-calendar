/** @jest-environment node */
import {readFileSync} from "node:fs";
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "../scripts/evidence/publishedClaimAudit.js";
import {readEvidenceDatabase} from "../scripts/evidence/database.js";
import {identityCoverage} from "../scripts/evidence/completeness.js";
const manifest=JSON.parse(readFileSync("docs/research/evidence/2027/published-gap-manifest-2026-12-16.json","utf8"));
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const key=r=>JSON.stringify(canonical([r.productionId,r.scope,r.field,r.value]));
test("published worklist snapshot covers every outstanding live claim exactly once",()=>{
 const report=auditPublishedClaims(publishedClaimInventory(),readPublishedChecks(process.cwd()));
 // Frozen worklist: completed keys may leave outstanding; new gaps require a new inventory.
 const live=new Map(report.rows.map(r=>[r.claimKey,r]));
 const keys=manifest.rows.map(key);
 expect(new Set(keys).size).toBe(keys.length);
 expect(manifest.rows).toHaveLength(125);
 expect(report.outstanding.every(r=>keys.includes(r.claimKey))).toBe(true);
 for(const row of manifest.rows){
  const current=live.get(key(row));
  if(current&&row.scope==="explicit")expect(current.dates).toEqual(row.dates);
 }
 const ids=[...new Set(manifest.rows.map(r=>r.productionId))].sort();
 const partitions=manifest.partition.flatMap(p=>p.productionIds);
 expect(ids).toHaveLength(122);
 expect(partitions).toEqual(ids);
 expect(manifest.partition.every(p=>p.productionIds.length>0&&p.productionIds.length<=25)).toBe(true);
});
test("frozen candidate and scheduled identity reconciliation is explicit",()=>{
 const db=readEvidenceDatabase(process.cwd());
 const coverage=identityCoverage(db);
 expect(db.inventory.candidates).toHaveLength(324);
 expect(coverage.filter(r=>!r.accounted)).toEqual([]);
 expect(db.heldCandidates).toHaveLength(19);
 const current=publishedClaimInventory();
 expect([...new Set(current.claims.map(r=>r.productionId))].sort()).toEqual(db.inventory.production.map(p=>p.id).sort());
});
