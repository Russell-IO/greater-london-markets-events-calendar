/** @jest-environment node */
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims,holidayExclusionImpact} from "../scripts/evidence/publishedClaimAudit.js";
import {calendarData} from "../js/data/2027/calendar.js";
import {getEventsForDate} from "../js/core/eventEngine.js";
const inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
test("live rendered values and dates are enumerated, not inferred from the frozen archive",()=>{
 expect(inventory.identities).toBe(328);
 expect(inventory.renderedOccurrences.explicit).toBe(623);
 expect(inventory.renderedOccurrences.legacy).toBe(0);
 const all=Array.from({length:365},(_,i)=>new Date(2027,0,i+1,12)).reduce((n,d)=>n+getEventsForDate(d,calendarData).length,0);
 expect(Object.values(inventory.renderedOccurrences).reduce((a,b)=>a+b,0)).toBe(all);
 expect(new Set(inventory.claims.map(r=>r.claimKey)).size).toBe(inventory.claims.length);
 expect(inventory.claims.some(r=>r.productionId==="sevenSistersMarket"&&r.field==="exceptionHours")).toBe(true);
 expect(inventory.claims.some(r=>r.productionId==="maltbyStreetMarket"&&r.scope==="explicit"&&r.field==="hours")).toBe(false);
 const actonHours=report.rows.find(r=>r.productionId==="actonGeneralMarket"&&r.field==="hours");
 expect(actonHours.status).toBe("supported");
 expect(actonHours.verification.reviewHistory.some(r=>r.status==="disputed")).toBe(true);
 expect(report.rows.find(r=>r.productionId==="actonGeneralMarket"&&r.field==="recurrence").status).toBe("supported");
 expect(report.rows.find(r=>r.productionId==="barkingMarket"&&r.field==="recurrence").status).toBe("supported");
 expect(report.rows.find(r=>r.productionId==="actonGeneralMarket"&&r.field==="bounds").status).toBe("not-established");
 expect(report.summary.complete).toBe(false);
 expect(report.summary.outstanding).toBeGreaterThan(0);
 expect(report.summary.byStatus.supported).toBeGreaterThan(0);
 console.log("PUBLISHED_VERIFICATION_CHECKPOINT "+JSON.stringify(report.summary));
 for(const r of report.outstanding)console.log("PUBLISHED_VERIFICATION_SLOT "+JSON.stringify({productionId:r.productionId,scope:r.scope,field:r.field,value:r.value,status:r.status,dates:r.scope==="explicit"?r.dates:undefined}));
});
test.each([false,true])("reject stale values, wrong date scope, duplicate reviews and unsuccessful retrieval as support (reverse batches: %s)",reverse=>{
 const mutate=fn=>{
  const copy=JSON.parse(JSON.stringify(batches));
  if(reverse)copy.reverse();
  fn(copy);
  return copy;
 };
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{
  b.flatMap(batch=>batch.checks).find(c=>c.field==="name").value="Changed name";
 }))).toThrow("stale");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{
  b.flatMap(batch=>batch.checks).find(c=>c.scope==="explicit").dates=[];
 }))).toThrow("Explicit scope mismatch");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{
  const batch=b.find(x=>x.checks.length);
  batch.checks.push(batch.checks[0]);
 }))).toThrow("Invalid or stale");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{
  const id=b.flatMap(batch=>batch.checks).find(c=>c.status==="supported").observationIds[0];
  b.flatMap(batch=>batch.observations).find(o=>o.id===id).outcome="blocked";
 }))).toThrow("Unretrieved source");
});

test("retired exclusion reviews retain original evidence and do not alter the 2027 occurrence count",()=>{
 const batch=batches.find(b=>b.retirements?.length);
 expect(batch.retirements).toHaveLength(15);
 expect(report.retiredExclusions).toHaveLength(batch.retirements.length+1);
 expect(report.summary.retiredExclusionClaims).toBe(batch.retirements.length+1);
 expect(report.retiredExclusions.every(r=>r.verification.status==="not-established"&&r.verification.observationIds.length>0)).toBe(true);
 expect(inventory.renderedOccurrences.normal).toBe(24376);
 const impact=holidayExclusionImpact();
 for(const r of report.retiredExclusions){
  expect(impact.some(i=>i.productionId===r.productionId)).toBe(false);
  expect(report.rows.some(i=>i.productionId===r.productionId&&i.field==="exclusions")).toBe(false);
 }
 expect(impact.some(r=>r.active.length&&r.redundant.length)).toBe(true);
});
test("cannot retire an operative exclusion or silently discard or duplicate old reviews",()=>{
 const mutate=fn=>{const copy=JSON.parse(JSON.stringify(batches));fn(copy);return copy;};
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{
  const t=b.find(x=>x.retirements?.length).retirements[0];
  const rule=calendarData.normalSchedules.find(r=>r.eventId===t.productionId);
  const scoped={...calendarData,normalSchedules:[rule],individualEvents:calendarData.individualEvents.filter(e=>e.eventId===rule.eventId)};
  const date=Array.from({length:365},(_,i)=>new Date(2027,0,i+1,12)).find(d=>getEventsForDate(d,scoped).some(e=>e.scheduleStatus==="normal"));
  expect(date).toBeDefined();
  t.value={dates:[`2027-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`]};
 }))).toThrow("Operative exclusion cannot be retired");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{b.find(x=>x.retirements?.length).retirements.pop();}))).toThrow("stale");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{const m=b.find(x=>x.retirements?.length);m.retirements.push(m.retirements[0]);}))).toThrow("Duplicate or live exclusion retirement");
});

test("published evidence metadata rejects impossible dates, malformed URLs and missing historical references",()=>{
 const mutate=fn=>{const copy=JSON.parse(JSON.stringify(batches));fn(copy);return copy;};
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{b.flatMap(x=>x.observations)[0].consultedOn="2026-02-30";}))).toThrow("consultation date");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{const o=b.flatMap(x=>x.observations)[0];o.url="https://";o.sourceId="source:"+o.url;}))).toThrow("URL");
 expect(()=>auditPublishedClaims(inventory,mutate(b=>{b.flatMap(x=>x.checks).find(c=>c.reviewHistory?.length).reviewHistory[0].observationIds=["missing"]; }))).toThrow("historical review");
});

test("Vinyl Friday explicit edition is supported and the superseded exclusion is retained historically",()=>{
 const id="oldSpitalfieldsVinylMarket";
 const rows=report.rows.filter(r=>r.productionId===id&&r.scope==="explicit");
 expect(rows.map(r=>r.field).sort()).toEqual(["category","dates","name","venue","visitorLink"]);
 expect(rows.every(r=>r.status===(r.field==="category"?"editorial-classification":"supported"))).toBe(true);
 expect(rows.find(r=>r.field==="dates").value).toEqual(["2027-01-01"]);
 const retired=report.retiredExclusions.find(r=>r.productionId===id);
 expect(retired.value).toEqual({dates:["2027-01-01"]});
 expect(retired.verification.status).toBe("not-established");
 expect(retired.verification.reviewHistory.length).toBeGreaterThan(0);
 const withoutEdition={...calendarData,individualEvents:calendarData.individualEvents.filter(e=>e.eventId!==id||e.date!=="2027-01-01")};
 expect(()=>auditPublishedClaims(publishedClaimInventory(withoutEdition),batches)).toThrow("Operative exclusion cannot be retired");
});

test("South Harrow ordinary hours and St James's selected bank-holiday closure have directly retrieved evidence",()=>{
 const harrow=report.rows.find(r=>r.productionId==="southHarrowIndoorMarket"&&r.field==="hours");
 expect(harrow.value).toBe("07:30–19:30");
 expect(harrow.status).toBe("supported");
 expect(harrow.verification.reviewHistory.some(h=>h.status==="not-established")).toBe(true);
 expect(report.rows.find(r=>r.productionId==="southHarrowIndoorMarket"&&r.field==="exclusions").status).toBe("not-established");
 const stJames=report.rows.find(r=>r.productionId==="stJamesStreetFoodMarket"&&r.field==="exclusions");
 expect(stJames.value).toEqual({dates:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-27","2027-12-28"]});
 expect(stJames.verification.reviewHistory.some(h=>h.status==="supported"&&JSON.stringify(h.value)===JSON.stringify({dates:["2027-01-01"]}))).toBe(true);
 expect(stJames.status).toBe("supported");
 expect(stJames.verification.reviewHistory.some(h=>h.status==="not-established")).toBe(true);
});

test("Tufnell Park Christmas Day exclusion is supported by market's standing policy",()=>{
 const row=report.rows.find(r=>r.productionId==="tufnellParkMarket"&&r.field==="exclusions");
 expect(row.value).toEqual({dates:["2027-12-25"]});
 expect(row.status).toBe("supported");
 expect(row.verification.reviewHistory.some(h=>h.status==="not-established")).toBe(true);
});

test("Camden festive hours have separate supported exact checks and unchanged ordinary hours",()=>{
 const rows=report.rows.filter(r=>r.productionId==="camdenMarket"&&r.scope==="normal");
 const festive=rows.find(r=>r.field==="hours"&&r.value==="12:00–18:00");
 expect(festive).toMatchObject({status:"supported",dates:["2027-01-01"]});
 const ordinary=rows.find(r=>r.field==="hours"&&r.value==="10:00–19:00");
 expect(ordinary.status).toBe("supported");
 expect(ordinary.dates).not.toContain("2027-01-01");
 expect(rows.find(r=>r.field==="exceptionHours")).toMatchObject({status:"supported",value:{"2027-01-01":{opens:"12:00",closes:"18:00"}}});
});

test("Local Makers July Abney dates are supported while Corner Corner is held without cancellation",()=>{
 const rows=report.rows.filter(r=>r.productionId==="localMakers");
 expect(rows.find(r=>r.field==="dates")).toMatchObject({status:"supported",value:["2027-02-06","2027-02-07","2027-07-03","2027-07-04","2027-11-20","2027-11-21","2027-11-27"]});
 expect(rows.find(r=>r.field==="venue"&&r.value==="Abney Public Hall, Stoke Newington, London")).toMatchObject({status:"supported",dates:["2027-02-06","2027-02-07","2027-07-03","2027-07-04","2027-11-20","2027-11-21"]});
 expect(rows.some(r=>r.field==="venue"&&r.value==="Corner Corner, Canada Water, London")).toBe(false);
 const historical=report.supersededClaims.find(r=>r.productionId==="localMakers"&&r.field==="venue"&&r.value==="Corner Corner, Canada Water, London");
 expect(historical.verification.dates).toEqual(["2027-04-03","2027-05-01","2027-06-05","2027-07-03","2027-08-07","2027-09-04"]);
 const hold=batches.find(b=>b.programmeReconciliation?.issue===949).programmeReconciliation;
 expect(hold.status).toBe("operator-confirmation-pending");
 expect(hold.heldOccurrences.map(e=>e.date)).toEqual(historical.verification.dates);
 expect(hold.heldOccurrences.every(e=>e.status==="disputed-not-cancelled")).toBe(true);
});

test("Local Makers rendered venue page-not-found is retained as non-confirmatory evidence",()=>{
 const batch=batches.find(b=>b.programmeReconciliation?.issue===949);
 const observation=batch.observations.find(o=>o.id==="published:2026-12-17:949:corner-owner-browser-404");
 expect(observation).toMatchObject({outcome:"page-not-found",url:"https://localmakers.uk/market-locations/corner-corner"});
 expect(batch.programmeReconciliation.observationIds).toContain(observation.id);
 expect(batch.programmeReconciliation.heldOccurrences.every(e=>e.status==="disputed-not-cancelled")).toBe(true);
 expect(report.rows.filter(r=>r.verification?.observationIds.includes(observation.id))).toEqual([]);
});


test("Brixton owner-rendered festive timetable confirms January only, not the aggregate 2027 holiday claim",()=>{
 const row=report.rows.find(r=>r.productionId==="brixtonVillageMarketRow"&&r.field==="exclusions");
 const observation=batches.flatMap(b=>b.observations).find(o=>o.id==="published:2026-12-17:48:brixton-owner-rendered-festive");
 expect(observation).toMatchObject({outcome:"owner-rendered-browser-screenshot",url:"https://brixtonvillage.com/a-last-minute-christmas-guide-for-the-south-london-local/"});
 expect(observation.facts).toContain("Confirms only 2027-01-01 closure");
 expect(row.verification.observationIds).toContain(observation.id);
 expect(row.status).toBe("not-established");
 expect(row.value.dates).toHaveLength(10);
 expect(row.value.dates).toContain("2027-01-01");
 expect(row.verification.nextReviewTrigger).toContain("Do not repeat 1 January verification");
});
