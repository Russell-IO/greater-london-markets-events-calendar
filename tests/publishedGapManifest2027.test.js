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
 // #890: an evidenced date correction changes an exact key without resolving its December gap.
 // Keep the frozen manifest intact, and allow only this explicit, historically linked successor.
 const predecessor=key({productionId:"portobelloGreenMarket",scope:"normal",field:"exclusions",value:{dates:["2027-01-01","2027-12-25","2027-12-26"]}});
 const successor=key({productionId:"portobelloGreenMarket",scope:"normal",field:"exclusions",value:{dates:["2027-01-01","2027-01-02","2027-01-03","2027-12-25","2027-12-26"]}});
 expect(keys).toContain(predecessor);
 expect(live.has(predecessor)).toBe(false);
 const revised=live.get(successor);
 expect(revised.status).toBe("not-established");
 expect(revised.verification.reviewHistory.some(h=>h.status==="not-established"&&key({...revised,value:h.value})===predecessor)).toBe(true);
 const stJamesBefore=key({productionId:"stJamesStreetFoodMarket",scope:"normal",field:"exclusions",value:{dates:["2027-01-01"]}});
 const stJamesAfter=key({productionId:"stJamesStreetFoodMarket",scope:"normal",field:"exclusions",value:{dates:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-27","2027-12-28"]}});
 expect(keys).toContain(stJamesBefore);
 expect(live.has(stJamesBefore)).toBe(false);
 const stJames=live.get(stJamesAfter);
 expect(stJames.status).toBe("supported");
 expect(stJames.verification.reviewHistory.some(h=>h.status==="supported"&&key({...stJames,value:h.value})===stJamesBefore)).toBe(true);
 // #895: the original month exclusion is preserved as a superseded exact key.
 const ruislipBefore=key({productionId:"ruislipDuckPondMarket",scope:"normal",field:"exclusions",value:{months:[1]}});
 const ruislipAfter=key({productionId:"ruislipDuckPondMarket",scope:"normal",field:"exclusions",value:{dates:["2027-01-03"]}});
 expect(keys).toContain(ruislipBefore);
 expect(live.has(ruislipBefore)).toBe(false);
 const historical=report.supersededClaims.find(r=>key(r)===ruislipBefore);
 expect(historical.disposition).toBe("changed-value");
 expect(key(historical.successor)).toBe(ruislipAfter);
 expect(historical.verification.status).toBe("not-established");
 expect(live.get(ruislipAfter).status).toBe("not-established");
 // #936: the frozen bounds gap is historically retained; a newly operative festive exclusion replaces the supported old exclusion.
 const capitalBounds=key({productionId:"capitalCarbootSunday",scope:"normal",field:"bounds",value:{from:"2027-02-01",until:"2027-11-30"}});
 const capitalOldEx=key({productionId:"capitalCarbootSunday",scope:"normal",field:"exclusions",value:{dates:["2027-03-28","2027-08-29"]}});
 const capitalNewEx=key({productionId:"capitalCarbootSunday",scope:"normal",field:"exclusions",value:{dates:["2027-01-03","2027-03-28","2027-08-29","2027-12-26"]}});
 expect(keys).toContain(capitalBounds);
 expect(live.has(capitalBounds)).toBe(false);
 expect(live.has(capitalOldEx)).toBe(false);
 expect(report.supersededClaims.find(r=>key(r)===capitalBounds)).toMatchObject({disposition:"removed-field",verification:{status:"not-established"}});
 const capitalEx=report.supersededClaims.find(r=>key(r)===capitalOldEx);
 expect(capitalEx.verification.status).toBe("supported");
 expect(key(capitalEx.successor)).toBe(capitalNewEx);
 expect(live.get(capitalNewEx).status).toBe("not-established");
 expect(report.outstanding.every(r=>keys.includes(r.claimKey)||[successor,ruislipAfter,capitalNewEx].includes(r.claimKey))).toBe(true);
 for(const row of manifest.rows){
  const current=live.get(key(row));
  if(current&&row.scope==="explicit"){
   if(row.productionId==="localMakers"&&row.field==="visitorLink"){
    expect(current.dates).toEqual(["2027-02-06","2027-02-07","2027-07-03","2027-07-04","2027-11-20","2027-11-21","2027-11-27"]);
    expect(current.verification.reviewHistory.some(h=>JSON.stringify(h.dates)===JSON.stringify(row.dates))).toBe(true);
   }else expect(current.dates).toEqual(row.dates);
  }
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
