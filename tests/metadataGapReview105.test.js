/** @jest-environment node */
import {readFileSync} from "node:fs";
import {readMetadataHistory,metadataHistorySummary} from "../scripts/evidence/metadataHistory.js";
const ledger=JSON.parse(readFileSync("docs/research/evidence/metadata-audits/2026-12-10-direct-url-gap-review-105.json","utf8"));
// Historical pointers are commit-relative. A live occurrence link uses its
// stable identity/date selector so calendar insertions cannot retarget it.
// #949 retains six historical Corner Corner editions outside the public schedule.
const makersReview=JSON.parse(readFileSync("docs/research/evidence/2027/published-verification/final-local-market-source-review-2026-12-05.json","utf8")).programmeReconciliation;
const originalCornerCommit="a540ed51493504a5dbdc044b3c746d2e9c4c82a3";
function historicalCorner(ref){
 if(ref.commit!==originalCornerCommit||ref.occurrence?.eventId!=="localMakers")return undefined;
 return makersReview.heldOccurrences.find(e=>e.eventId===ref.occurrence.eventId&&e.date===ref.occurrence.date);
}
function resolve(ref, value=JSON.parse(readFileSync(ref.path,"utf8"))){
 let parts=ref.pointer.slice(1).split("/");
 if(ref.occurrence){
  expect(ref.path).toBe("data/2027/calendar.json");
  expect(parts[0]).toBe("individualEvents");
  expect(parts[1]).toMatch(/^\d+$/);
  const held=historicalCorner(ref);
  const matches=held?[held]:value.individualEvents.filter(e=>e.eventId===ref.occurrence.eventId&&e.date===ref.occurrence.date);
  expect(matches).toHaveLength(1);
  value=matches[0];
  parts=parts.slice(2);
 }
 for(const part of parts)value=value[part.replace(/~1/g,"/").replace(/~0/g,"~")];
 return value;
}
test("baseline direct URL reviews preserve original records and resolvable links",()=>{
 const gaps=metadataHistorySummary(readMetadataHistory(process.cwd())).gaps;
 expect(ledger.reviews).toHaveLength(50);
 expect(new Set(ledger.reviews.map(r=>r.original.path+r.original.pointer)).size).toBe(50);
 for(const row of ledger.reviews){
  expect(gaps.some(g=>g.path===row.original.path&&g.pointer===row.original.pointer&&g.missingSourceReference)).toBe(true);
  const original=resolve(row.original);
  expect([...row.eventIds].sort()).toEqual([...(original.eventIds??[original.eventId])].sort());
  for(const link of row.links){
   if(link.path==="data/2027/calendar.json"&&link.pointer.startsWith("/individualEvents/")){
    expect(link.occurrence).toBeDefined();
    expect(row.eventIds).toContain(link.occurrence.eventId);
   }
   expect(resolve(link)).toBeDefined();
  }
  if(row.recoveredBulkEvidence){
   expect(row.recoveredBulkEvidence.sha256).toMatch(/^[a-f0-9]{64}$/);
   expect(row.recoveredBulkEvidence.recordIds.length).toBeGreaterThan(0);
  }
 }
 expect(ledger.reviews.filter(r=>r.disposition==="original-bulk-evidence-recovered")).toHaveLength(8);
});

test("historical occurrence links remain exact after insertion or reordering",()=>{
 const links=ledger.reviews.flatMap(row=>row.links).filter(link=>link.occurrence);
 expect(links).toHaveLength(27);
 const data=JSON.parse(readFileSync("data/2027/calendar.json","utf8"));
 const reordered={...data,individualEvents:[...data.individualEvents].reverse()};
 for(const link of links)expect(resolve(link,reordered)).toEqual(resolve(link,data));
 const first=links.find(link=>!historicalCorner(link));
 const missing={...data,individualEvents:data.individualEvents.filter(e=>e.eventId!==first.occurrence.eventId||e.date!==first.occurrence.date)};
 expect(()=>resolve(first,missing)).toThrow();
});

test("superseded Corner Corner links retain the original Southwark source, including 3 July",()=>{
 const links=ledger.reviews.flatMap(row=>row.links).filter(link=>historicalCorner(link));
 expect(links).toHaveLength(6);
 expect(links.map(link=>link.occurrence.date)).toEqual(["2027-04-03","2027-05-01","2027-06-05","2027-07-03","2027-08-07","2027-09-04"]);
 for(const link of links){
  expect(historicalCorner(link).status).toBe("disputed-not-cancelled");
  expect(resolve(link).url).toBe("https://www.southwark.gov.uk/southwark-presents/spooksville-surrey-quays");
 }
});
