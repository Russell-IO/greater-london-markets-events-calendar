/** @jest-environment node */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { calendarData } from "../js/data/2027/calendar.js";
import { eventCatalog } from "../js/data/eventCatalog.js";
import { migrateLegacyManifest } from "../scripts/evidence/legacyImport.js";
import { readEvidenceDatabase, evidenceSources, evidenceCoverage, databaseSummary, eventHistory, exportEvidence, toCsv, occurrenceEvidenceCoverage, normalRuleEvidenceCoverage } from "../scripts/evidence/database.js";

const root=process.cwd();
const db=readEvidenceDatabase(root);
const load=path=>readFileSync(resolve(root,path),"utf8");
const json=path=>JSON.parse(load(path));
const hash=content=>createHash("sha1").update("blob "+Buffer.byteLength(content,"utf8")+"\0").update(content).digest("hex");
const pointer=(doc,ref)=>ref.split("/").slice(1).reduce((v,key)=>v?.[key.replace(/~1/g,"/").replace(/~0/g,"~")],doc);
const unique=values=>expect(new Set(values).size).toBe(values.length);
const candidateKeys=new Set(db.inventory.candidates.map(c=>c.key));
const productionIds=new Set(db.inventory.production.map(p=>p.id));
const archivePaths=new Set(db.archiveIndex.archives.map(a=>a.path));

describe("2027 provenance database frozen inventory and migration",()=>{
  test("all published date pairs, full overrides, normal rules and IDs match the calendar",()=>{
    const dated=db.inventory.production.flatMap(p=>p.explicitOccurrences.map(e=>({eventId:p.id,...e})));
    const byKey=(a,b)=>(a.date+"|"+a.eventId).localeCompare(b.date+"|"+b.eventId);
    // Exact live admission qualifications, with the original archival values retained.
    const judysChecks=json("docs/research/evidence/2027/published-verification/judys-2026-12-05.json").checks.filter(c=>c.field==="hours"&&c.reviewHistory?.some(h=>h.status==="not-established"&&h.value!==c.value));
    const admissionChanges=new Map(judysChecks.flatMap(c=>c.dates.map(date=>[date+"|"+c.productionId,{before:c.reviewHistory.find(h=>h.status==="not-established"&&h.value!==c.value).value,after:c.value}])));
    expect(admissionChanges.size).toBe(12);
    const correctedDated=dated.map(event=>{
      const change=admissionChanges.get(event.date+"|"+event.eventId);
      if(!change)return event;
      expect(event.overrides.time).toBe(change.before);
      return {...event,overrides:{...event.overrides,time:change.after}};
    });
    const pride=correctedDated.find(e=>e.eventId==="prideLondonParade"&&e.date==="2027-07-03");
    expect(pride).toBeDefined();
    expect(pride.overrides).toBeUndefined();
    const visitorCorrected=correctedDated.map(e=>e===pride?{...e,overrides:{link:"https://prideinlondon.org/"}}:e);
    const festiveCorrected=visitorCorrected.map(e=>{
      if(e.eventId==="kingstonChristmasMarket"){
        const expected=e.date==="2027-01-03"?"10:00–18:00":"10:00–20:00";
        expect(e.overrides.time).toBe(expected);
        return {...e,overrides:{...e.overrides,time:expected+" (gift stalls; food and bar hours vary)"}};
      }
      if(e.eventId==="destinationsTravelShow"){
        expect(e.overrides.location).toBeUndefined();
        return {...e,overrides:{...e.overrides,location:"Olympia, Olympia Way, London W14 8UX (Grand Hall entrance)"}};
      }
      return e;
    });
    const publicVisitorCorrected=festiveCorrected.map(e=>{
      if(e.eventId==="londonFilmFair"&&["2027-09-05","2027-11-07"].includes(e.date)){
        expect(e.overrides.time).toBe("08:00–16:00");
        return {...e,overrides:{...e.overrides,time:"08:00–16:00 (standard entry from 10:00)"}};
      }
      if(e.eventId==="londonArtFair"){
        expect(e.overrides.link).toBeUndefined();
        return {...e,overrides:{...e.overrides,link:"https://www.businessdesigncentre.co.uk/event/london-art-fair-2027/"}};
      }
      if(["slcCatford","slcDulwich","slcMansion","slcNewCross"].includes(e.eventId)){
        expect(e.overrides).toBeUndefined();
        return {...e,overrides:{link:"https://www.solastcenturyfair.co.uk/"}};
      }
      return e;
    });
    const loanhoodLinkCorrected=publicVisitorCorrected.map(e=>{
      if(e.eventId==="loanhoodBarkingClothesSwap"&&e.date==="2027-01-09"){
        expect(e.overrides.link).toBeUndefined();
        return {...e,overrides:{...e.overrides,link:"https://www.eventbrite.co.uk/e/loanhood-barking-dagenham-clothes-swap-tickets-2005135255526?aff=ebdssbdestsearch"}};
      }
      return e;
    });
    const visitorAddressCorrected=loanhoodLinkCorrected.map(e=>{
      if(e.eventId==="collectFair"){
        expect(e.overrides.link).toBeUndefined();
        return {...e,overrides:{...e.overrides,link:"https://www.somersethouse.org.uk/press/somerset-house-announces-2027-programme-highlights"}};
      }
      if(e.eventId==="londonParade"){
        expect(e.overrides.link).toBeUndefined();
        return {...e,overrides:{...e.overrides,link:"https://www.visitlondon.com/things-to-do/event/42844535-new-year-s-day-in-london"}};
      }
      if(e.eventId==="bostonManorFarmers"){
        expect(e.overrides).toBeUndefined();
        return {...e,overrides:{location:"Walled Garden, Boston Manor Park, Brentford TW8 9JU (park visitor postcode)"}};
      }
      return e;
    });
    const newlyAnnouncedCarBoot=["2027-05-02","2027-06-06","2027-07-04","2027-08-01"].map(date=>({date,eventId:"carBoot"}));
    // Apply the separately recorded #31 occurrence-level geography evidence.
    // The frozen inventory is unchanged; every added override must match a
    // dated evidence record, and no other override is relaxed.
    const venueEvidence=json("docs/research/evidence/metadata/2026-12-09-occurrences-19.json");
    const venueByKey=new Map(venueEvidence.occurrences.map(e=>[e.date+"|"+e.eventId,e]));
    expect(venueByKey.size).toBe(26);
    expect(venueEvidence.occurrences).toHaveLength(26);
    const reconciledKeys=new Set();
    const geographyCorrected=visitorAddressCorrected.map(e=>{
      const key=e.date+"|"+e.eventId;
      const record=venueByKey.get(key);
      if(!record)return e;
      expect(e.overrides.location).toBe(record.location);
      expect(e.overrides.geography).toBeUndefined();
      reconciledKeys.add(key);
      return {...e,overrides:{...e.overrides,geography:{
        location:record.location,
        borough:{id:record.boroughId,verification:"verified",source:{
          url:record.sourceUrl,reviewedOn:venueEvidence.reviewedOn,method:record.observation
        }}
      }}};
    });
    expect(reconciledKeys.size).toBe(venueByKey.size);
    const carnivalEvidence=json("docs/research/evidence/metadata/2026-12-09-final-routes-22.json");
    const carnivalByDate=new Map(carnivalEvidence.occurrences.map(e=>[e.date,e]));
    expect(carnivalByDate.size).toBe(3);
    const carnivalReconciled=new Set();
    const carnivalCorrected=geographyCorrected.map(e=>{
      const record=e.eventId==="nottingHillCarnival"?carnivalByDate.get(e.date):null;
      if(!record)return e;
      expect(record.eventId).toBe(e.eventId);
      for(const key of Object.keys(record.additions)){
        expect(["geography","admission"]).toContain(key);
        expect(e.overrides[key]).toBeUndefined();
      }
      carnivalReconciled.add(e.date);
      return {...e,overrides:{...e.overrides,...record.additions}};
    });
    expect(carnivalReconciled.size).toBe(3);
    // Reconcile only the six evidenced winter-fair admission overrides (#31).
    const winterEvidence=json("docs/research/evidence/metadata/2026-12-09-venue-admission-38.json");
    const winterRecords=winterEvidence.admissionRecords.filter(r=>r.eventId==="decorativeFair");
    const winterByDate=new Map(winterRecords.map(r=>[r.date,r]));
    expect(winterRecords).toHaveLength(6);
    expect([...winterByDate.keys()].sort()).toEqual(["2027-01-19","2027-01-20","2027-01-21","2027-01-22","2027-01-23","2027-01-24"]);
    const winterReconciled=new Set();
    const winterCorrected=carnivalCorrected.map(e=>{
      const record=e.eventId==="decorativeFair"?winterByDate.get(e.date):null;
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(winterEvidence.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      winterReconciled.add(e.date);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(winterReconciled.size).toBe(6);
    const treasureEvidence=json("docs/research/evidence/metadata/2026-12-09-venue-admission-40.json");
    const treasurePreview=treasureEvidence.admissionRecords.filter(r=>r.eventId==="treasureHouseFair"&&r.date);
    expect(treasurePreview).toHaveLength(1);
    expect(treasurePreview[0].date).toBe("2027-06-23");
    let previewCount=0;
    const treasureCorrected=winterCorrected.map(e=>{
      if(e.eventId!=="treasureHouseFair"||e.date!==treasurePreview[0].date)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(treasurePreview[0].admission.evidence.url).toBe(treasurePreview[0].url);
      expect(treasurePreview[0].admission.evidence.reviewedOn).toBe(treasureEvidence.reviewedOn);
      previewCount++;
      return {...e,overrides:{...e.overrides,admission:treasurePreview[0].admission}};
    });
    expect(previewCount).toBe(1);
    const firstsEvidence=json("docs/research/evidence/metadata/2026-12-09-venue-admission-43.json");
    const firstsRecords=firstsEvidence.admissionRecords.filter(r=>r.eventId==="firstsLondon");
    const firstsByDate=new Map(firstsRecords.map(r=>[r.date,r]));
    expect(firstsRecords).toHaveLength(4);
    expect([...firstsByDate.keys()].sort()).toEqual(["2027-05-20","2027-05-21","2027-05-22","2027-05-23"]);
    const firstsReconciled=new Set();
    const firstsCorrected=treasureCorrected.map(e=>{
      const record=e.eventId==="firstsLondon"?firstsByDate.get(e.date):null;
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(firstsEvidence.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      firstsReconciled.add(e.date);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(firstsReconciled.size).toBe(4);
    const judysEvidence=json("docs/research/evidence/metadata/2026-12-10-admission-55.json");
    const judysByKey=new Map(judysEvidence.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(judysEvidence.admissionRecords).toHaveLength(4);
    expect([...judysByKey.keys()].sort()).toEqual(["2027-01-17|judysEastLondon","2027-01-29|judysHydePark","2027-02-13|judysBlackheath","2027-02-21|judysChelsea"]);
    const judysReconciled=new Set();
    const judysCorrected=firstsCorrected.map(e=>{
      const key=e.date+"|"+e.eventId;
      const record=judysByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(e.overrides.link);
      expect(record.admission.evidence.reviewedOn).toBe(judysEvidence.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      judysReconciled.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(judysReconciled.size).toBe(4);
    const batch57=json("docs/research/evidence/metadata/2026-12-10-admission-57.json");
    const batch57ByKey=new Map(batch57.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(batch57.admissionRecords).toHaveLength(7);
    expect([...batch57ByKey.keys()].sort()).toEqual(["2027-01-09|adventureTravelShow","2027-01-10|adventureTravelShow","2027-01-24|londonFilmFair","2027-04-04|londonFilmFair","2027-06-06|londonFilmFair","2027-09-05|londonFilmFair","2027-11-07|londonFilmFair"]);
    const batch57Reconciled=new Set();
    const batch57Corrected=judysCorrected.map(e=>{
      const key=e.date+"|"+e.eventId;
      const record=batch57ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch57.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      batch57Reconciled.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(batch57Reconciled.size).toBe(7);
    const batch58=json("docs/research/evidence/metadata/2026-12-10-admission-58.json");
    const localByDate=new Map(batch58.admissionRecords.map(r=>[r.date,r]));
    expect(batch58.admissionRecords).toHaveLength(11);
    expect(localByDate.size).toBe(11);
    const localReconciled=new Set();
    const localCorrected=batch57Corrected.map(e=>{
      const record=e.eventId==="localMakers"?localByDate.get(e.date):null;
      if(!record)return e;
      expect(record.eventId).toBe(e.eventId);
      expect(e.overrides.location).toBe(record.location);
      expect(e.overrides.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch58.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      const geography=e.overrides.geography;
      expect(geography.coordinates).toBeUndefined();
      localReconciled.add(e.date);
      return {...e,overrides:{...e.overrides,admission:record.admission,...(record.coordinates?{geography:{...geography,coordinates:record.coordinates}}:{})}};
    });
    expect(localReconciled.size).toBe(11);
    expect(batch58.admissionRecords.filter(r=>r.coordinates)).toHaveLength(6);
    const batch60=json("docs/research/evidence/metadata/2026-12-10-admission-60.json");
    expect(batch60.admissionRecords).toHaveLength(1);
    const frockRecord=batch60.admissionRecords[0];
    expect([frockRecord.eventId,frockRecord.date]).toEqual(["frockMeChelsea","2027-02-07"]);
    let frockCount=0;
    const frockCorrected=localCorrected.map(e=>{
      if(e.eventId!==frockRecord.eventId||e.date!==frockRecord.date)return e;
      expect(e.overrides.admission).toBeUndefined();
      expect(frockRecord.admission.evidence.url).toBe(frockRecord.url);
      expect(frockRecord.admission.evidence.reviewedOn).toBe(batch60.reviewedOn);
      expect(frockRecord.admission.evidence.verification).toBe("verified");
      frockCount++;
      return {...e,overrides:{...e.overrides,admission:frockRecord.admission}};
    });
    expect(frockCount).toBe(1);
    const batch62=json("docs/research/evidence/metadata/2026-12-10-admission-62.json");
    const fleaByKey=new Map(batch62.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(batch62.admissionRecords).toHaveLength(9);
    expect(fleaByKey.size).toBe(9);
    const fleaReconciled=new Set();
    const fleaCorrected=frockCorrected.map(e=>{
      const key=e.date+"|"+e.eventId;
      const record=fleaByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch62.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      fleaReconciled.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(fleaReconciled.size).toBe(9);
    const winter63=json("docs/research/evidence/metadata/2026-12-10-admission-63.json");
    const winter63ByKey=new Map(winter63.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(winter63.admissionRecords).toHaveLength(15);
    expect(winter63ByKey.size).toBe(15);
    const winter63Seen=new Set();
    const winter63Corrected=fleaCorrected.map(e=>{
      const key=e.date+"|"+e.eventId;
      const record=winter63ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(winter63.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      winter63Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(winter63Seen.size).toBe(15);
    const judys67=json("docs/research/evidence/metadata/2026-12-10-admission-67.json");
    expect(judys67.admissionRecords).toHaveLength(1);
    const record67=judys67.admissionRecords[0];
    expect([record67.eventId,record67.date]).toEqual(["judysCrouchEnd","2027-01-31"]);
    let judys67Count=0;
    const judys67Corrected=winter63Corrected.map(e=>{
      if(e.eventId!==record67.eventId||e.date!==record67.date)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record67.admission.evidence.url).toBe(record67.url);
      expect(record67.admission.evidence.reviewedOn).toBe(judys67.reviewedOn);
      expect(record67.admission.evidence.verification).toBe("verified");
      judys67Count++;
      return {...e,overrides:{...e.overrides,admission:record67.admission}};
    });
    expect(judys67Count).toBe(1);
    const borough68=json("docs/research/evidence/metadata/2026-12-10-borough-68.json");
    const borough68ByKey=new Map(borough68.occurrenceGeographyRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(borough68ByKey.size).toBe(15);
    const borough68Seen=new Set();
    const borough68Corrected=judys67Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=borough68ByKey.get(key);
      if(!record)return e;
      expect(e.overrides.geography).toBeUndefined();
      expect(record.geography.location).toBe(e.overrides.location);
      expect(record.geography.borough.source.reviewedOn).toBe(borough68.reviewedOn);
      expect(record.geography.borough.verification).toBe("verified");
      borough68Seen.add(key);
      return {...e,overrides:{...e.overrides,geography:record.geography}};
    });
    expect(borough68Seen.size).toBe(15);
    const april70=json("docs/research/evidence/metadata/2026-12-10-admission-70.json");
    const april70ByKey=new Map(april70.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(april70ByKey.size).toBe(2);
    const april70Seen=new Set();
    const april70Corrected=borough68Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=april70ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(april70.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      april70Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(april70Seen.size).toBe(2);
    const venue74=json("docs/research/evidence/metadata/2026-12-10-venue-74.json");
    const venue74ByKey=new Map(venue74.occurrenceGeographyRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(venue74ByKey.size).toBe(6);
    const venue74Seen=new Set();
    const venue74Corrected=april70Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=venue74ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.geography?.coordinates).toBeUndefined();
      expect(record.geography.coordinates.source.reviewedOn).toBe(venue74.reviewedOn);
      expect(record.geography.coordinates.verification).toBe("verified");
      if(e.overrides?.geography)expect(record.geography.borough).toEqual(e.overrides.geography.borough);
      venue74Seen.add(key);
      return {...e,overrides:{...e.overrides,geography:record.geography}};
    });
    expect(venue74Seen.size).toBe(6);
    const batch80=json("docs/research/evidence/metadata/2026-12-10-venue-admission-80.json");
    const batch80ByKey=new Map(batch80.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(batch80ByKey.size).toBe(2);
    const batch80Seen=new Set();
    const batch80Corrected=venue74Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=batch80ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch80.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      batch80Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(batch80Seen.size).toBe(2);
    const batch81=json("docs/research/evidence/metadata/2026-12-10-admission-81.json");
    const batch81ByKey=new Map(batch81.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(batch81ByKey.size).toBe(8);
    const batch81Seen=new Set();
    const batch81Corrected=batch80Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=batch81ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch81.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      batch81Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(batch81Seen.size).toBe(8);
    const batch82=json("docs/research/evidence/metadata/2026-12-10-admission-82.json");
    const batch82ByKey=new Map(batch82.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(batch82ByKey.size).toBe(7);
    const batch82Seen=new Set();
    const batch82Corrected=batch81Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=batch82ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(batch82.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      batch82Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(batch82Seen.size).toBe(7);
    const closeout165=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-165.json");
    const closeout165ByKey=new Map(closeout165.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout165.admissionRecords).toHaveLength(7);
    expect(closeout165ByKey.size).toBe(7);
    const closeout165Seen=new Set();
    const closeout165Corrected=batch82Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout165ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout165.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      closeout165Seen.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(closeout165Seen.size).toBe(7);
    const closeout166=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-166.json");
    expect(closeout166.admissionRecords).toHaveLength(1);
    const record166=closeout166.admissionRecords[0];
    expect(record166.eventId).toBe("adamsAntiques");
    expect(record166.date).toBe("2027-01-24");
    expect(record166.admission.evidence.url).toBe(record166.url);
    expect(record166.admission.evidence.reviewedOn).toBe(closeout166.reviewedOn);
    expect(record166.admission.evidence.verification).toBe("verified");
    let seen166=0;
    const closeout166Corrected=closeout165Corrected.map(e=>{
      if(e.date!==record166.date||e.eventId!==record166.eventId)return e;
      expect(e.overrides?.admission).toBeUndefined();
      seen166++;
      return {...e,overrides:{...e.overrides,admission:record166.admission}};
    });
    expect(seen166).toBe(1);
    const closeout168=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-168.json");
    expect(closeout168.admissionRecords).toHaveLength(18);
    const closeout168ByKey=new Map(closeout168.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout168ByKey.size).toBe(18);
    const seen168=new Set();
    const closeout168Corrected=closeout166Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout168ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout168.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen168.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen168.size).toBe(18);
    const closeout170=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-170.json");
    expect(closeout170.admissionRecords).toHaveLength(7);
    const closeout170ByKey=new Map(closeout170.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout170ByKey.size).toBe(7);
    const seen170=new Set();
    const closeout170Corrected=closeout168Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout170ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout170.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen170.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen170.size).toBe(7);
    const closeout171=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-171.json");
    expect(closeout171.admissionRecords).toHaveLength(4);
    const closeout171ByKey=new Map(closeout171.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout171ByKey.size).toBe(4);
    const seen171=new Set();
    const closeout171Corrected=closeout170Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout171ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout171.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen171.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen171.size).toBe(4);
    const closeout172=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-172.json");
    expect(closeout172.admissionRecords).toHaveLength(9);
    const closeout172ByKey=new Map(closeout172.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout172ByKey.size).toBe(9);
    const seen172=new Set();
    const closeout172Corrected=closeout171Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout172ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout172.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen172.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen172.size).toBe(9);
    const closeout174=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-174.json");
    expect(closeout174.admissionRecords).toHaveLength(10);
    const closeout174ByKey=new Map(closeout174.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout174ByKey.size).toBe(10);
    const seen174=new Set();
    const closeout174Corrected=closeout172Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout174ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout174.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen174.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen174.size).toBe(10);
    const closeout175=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-175.json");
    expect(closeout175.admissionRecords).toHaveLength(4);
    const closeout175ByKey=new Map(closeout175.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout175ByKey.size).toBe(4);
    const seen175=new Set();
    const closeout175Corrected=closeout174Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout175ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout175.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen175.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen175.size).toBe(4);
    const closeout176=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-176.json");
    expect(closeout176.admissionRecords).toHaveLength(8);
    const closeout176ByKey=new Map(closeout176.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout176ByKey.size).toBe(8);
    const seen176=new Set();
    const closeout176Corrected=closeout175Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout176ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout176.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen176.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen176.size).toBe(8);
    const closeout177=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-177.json");
    expect(closeout177.admissionRecords).toHaveLength(4);
    const closeout177ByKey=new Map(closeout177.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout177ByKey.size).toBe(4);
    const seen177=new Set();
    const closeout177Corrected=closeout176Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout177ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout177.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen177.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen177.size).toBe(4);
    const closeout178=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-178.json");
    expect(closeout178.admissionRecords).toHaveLength(2);
    const closeout178ByKey=new Map(closeout178.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout178ByKey.size).toBe(2);
    const seen178=new Set();
    const closeout178Corrected=closeout177Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout178ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout178.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen178.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen178.size).toBe(2);
    const closeout179=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-179.json");
    expect(closeout179.admissionRecords).toHaveLength(4);
    const closeout179ByKey=new Map(closeout179.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout179ByKey.size).toBe(4);
    const seen179=new Set();
    const closeout179Corrected=closeout178Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout179ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout179.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen179.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen179.size).toBe(4);
    const closeout180=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-180.json");
    expect(closeout180.admissionRecords).toHaveLength(4);
    const closeout180ByKey=new Map(closeout180.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout180ByKey.size).toBe(4);
    const seen180=new Set();
    const closeout180Corrected=closeout179Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout180ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout180.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen180.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen180.size).toBe(4);
    const closeout181=json("docs/research/evidence/metadata/2026-12-11-closeout-admission-181.json");
    expect(closeout181.admissionRecords).toHaveLength(2);
    const closeout181ByKey=new Map(closeout181.admissionRecords.map(r=>[r.date+"|"+r.eventId,r]));
    expect(closeout181ByKey.size).toBe(2);
    const seen181=new Set();
    const closeout181Corrected=closeout180Corrected.map(e=>{
      const key=e.date+"|"+e.eventId,record=closeout181ByKey.get(key);
      if(!record)return e;
      expect(e.overrides?.admission).toBeUndefined();
      expect(record.admission.evidence.url).toBe(record.url);
      expect(record.admission.evidence.reviewedOn).toBe(closeout181.reviewedOn);
      expect(record.admission.evidence.verification).toBe("verified");
      seen181.add(key);
      return {...e,overrides:{...e.overrides,admission:record.admission}};
    });
    expect(seen181.size).toBe(2);
    const vinylEvidence=json("docs/research/evidence/2027/published-verification/spitalfields-canopy-eleven-2026-12-05.json");
    const vinylDate=vinylEvidence.checks.find(c=>c.productionId==="oldSpitalfieldsVinylMarket"&&c.scope==="explicit"&&c.field==="dates");
    expect(vinylDate.status).toBe("supported");
    expect(vinylDate.value).toEqual(["2027-01-01"]);
    const announcedVinyl=vinylDate.value.map(date=>({date,eventId:vinylDate.productionId}));
    // #949: preserve the frozen Corner Corner records, but hold the six unresolved editions.
    const makersReconciliation=json("docs/research/evidence/2027/published-verification/final-local-market-source-review-2026-12-05.json").programmeReconciliation;
    const heldMakers=makersReconciliation.heldOccurrences;
    expect(heldMakers.map(e=>e.date)).toEqual(["2027-04-03","2027-05-01","2027-06-05","2027-07-03","2027-08-07","2027-09-04"]);
    expect(heldMakers.every(e=>e.status==="disputed-not-cancelled")).toBe(true);
    const heldKeys=new Set(heldMakers.map(e=>e.date+"|"+e.eventId));
    expect(closeout181Corrected.filter(e=>heldKeys.has(e.date+"|"+e.eventId)).sort(byKey)).toEqual(heldMakers.map(e=>({date:e.date,eventId:e.eventId,overrides:e.overrides})).sort(byKey));
    const retainedMakers=closeout181Corrected.filter(e=>!heldKeys.has(e.date+"|"+e.eventId));
    const abneyFixture=retainedMakers.find(e=>e.eventId==="localMakers"&&e.date==="2027-02-06");
    const julyMakers=["2027-07-03","2027-07-04"].map(date=>({...abneyFixture,date,overrides:{...abneyFixture.overrides,admission:{...abneyFixture.overrides.admission,evidence:{url:"https://localmakers.uk/markets",reviewedOn:"2026-12-17",verification:"verified"},notes:"Organiser's 2027 visitor programme states free admission to every market. Purchases separate; recheck if policy changes."}}}));
    expect([...retainedMakers,...julyMakers,...newlyAnnouncedCarBoot,...announcedVinyl].sort(byKey)).toEqual([...calendarData.individualEvents].sort(byKey));
    const byId=(a,b)=>a.eventId.localeCompare(b.eventId);
    // Preserve the frozen migration inventory; apply only explicitly evidenced live corrections.
    const frozenRules=db.inventory.production.flatMap(p=>p.normalRule?[p.normalRule]:[]);
    const holidayCorrections={
      lloydParkMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      richmondDuckPondMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      vennStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      victoriaParkMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      broadwayMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      primroseHillFoodMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      barnesFarmers:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      brookGreenFarmers:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      queensMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      queensSundayMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      oldSpitalfieldsVinylMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      hoxtonStreetMarket:{before:["2027-01-01","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-26","2027-12-27","2027-12-28"],after:["2027-12-25"]},
      ridleyRoadMarket:{before:["2027-01-01","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-26","2027-12-27","2027-12-28"],after:["2027-01-01","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"]},
      archwayMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      camdenPassageMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      exmouthMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      stroudGreenMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      tufnellParkMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      whitecrossStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      chatsworthRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      princessMayCarBoot:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      stAugustinesCarBoot:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lowerMarshMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      bromleyCharterMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      hounslowWestMarketCarBoot:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      newAddingtonMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      southHarrowIndoorMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      stJamesStreetFoodMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-27","2027-12-28"]},
      hampsteadSaturdayIndoorMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      islingtonSquareSaturdayMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      rathboneMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      elephantPassageLatinAmericanMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      fulhamFarmersMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      camberwellGreenMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      catfordMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      deptfordMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      westernInternationalSundayMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      ridleyRoadSundayCollective:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      bethnalGreenMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      brickLaneStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      chrispStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      columbiaRoadFlowerMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      petticoatLaneMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      petticoatLaneStreetFood:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      romanRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      romanRoadSquareMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      watneyMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      whitechapelMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      earlhamStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      goodgePlaceMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      leatherLaneMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      plenderStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      swissCottageMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      walthamstowMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      walthamstowSaturdaySocial:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      walthamstowSundaySocialMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      alfiesAntiques:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      kellandRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      woodgrangeMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      theGroveMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      lfmBalham:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmEaling:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmNottingHill:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmParliamentHill:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmPimlicoRoad:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmSouthKensington:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmTwickenham:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmWestHampstead:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      lfmWimbledon:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      alexandraPalaceFarmersMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      beckenhamPlaceFarmers:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      brockleyMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      crystalPalaceFoodMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      herneHillMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      hornimanMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      ovalFarmersMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      stepneyCityFarmFarmersMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      telegraphHillMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      northEndRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      berwickStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      churchStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      rupertStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      struttonGroundMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      tachbrookStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      shepherdsBushMarket:{before:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-26","2027-12-27","2027-12-28"],after:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"]},
      enfieldMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      romfordMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      barkingMarket:{before:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-26","2027-12-27","2027-12-28"],after:["2027-01-01","2027-03-26","2027-03-29","2027-05-03","2027-05-31","2027-08-30","2027-12-25","2027-12-27","2027-12-28"]},
      woodStreetIndoorMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      maltbyStreetMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25","2027-12-26"]},
      portobelloGreenMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-01-02","2027-01-03","2027-12-25","2027-12-26"]},
      portobelloRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      northCrossRoadMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      bermondseyAntiqueMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01"]},
      blueMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-01","2027-12-25"]},
      lfmHighStreetKensington:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmIslington:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmMarylebone:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmQueensPark:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmWalthamstow:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmBlackheath:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      lfmHighburyFields:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-26"]},
      queensCrescentMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      stokeNewingtonFarmersMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-01-02","2027-12-25"]},
      camdenMarket:{before:["2027-01-01","2027-12-25","2027-12-26"],after:["2027-12-25"]},
      greenwichMarket:{before:["2027-01-01","2027-01-04","2027-01-11","2027-01-18","2027-01-25","2027-02-01","2027-02-08","2027-12-25","2027-12-26"],after:["2027-01-04","2027-01-11","2027-01-18","2027-01-25","2027-02-01","2027-02-08","2027-12-25"]}
    };
    const monthOnlyCorrections={
      wansteadMarket:9,
      ruislipDuckPondMarket:1,
      hamParadeMarket:1,
      kewVillageMarket:1,
      royalArsenalProducersMarket:12,
      kidbrookeVillageMarket:12
    };
    const expectedRules=frozenRules.map(rule=>{
      if(Object.hasOwn(monthOnlyCorrections,rule.eventId)){
        const month=monthOnlyCorrections[rule.eventId];
        expect(rule.exclude).toEqual({months:[month],dates:["2027-01-01","2027-12-25","2027-12-26"]});
        return {...rule,exclude:{months:[month]}};
      }
      const change=holidayCorrections[rule.eventId];
      if(!change)return rule;
      expect(rule.exclude.dates).toEqual(change.before);
      return {...rule,exclude:{...rule.exclude,dates:change.after}};
    });
    const retirementPath="docs/research/evidence/2027/published-verification/non-operative-exclusions-2026-12-06.json";
    const retirements=[...json(retirementPath).retirements,...vinylEvidence.retirements];
    const byRetiredId=new Map(retirements.map(r=>[r.productionId,r]));
    expect(byRetiredId.size).toBe(retirements.length);
    const correctedRules=expectedRules.map(rule=>{
      const retirement=byRetiredId.get(rule.eventId);
      if(!retirement)return rule;
      expect(rule.exclude).toEqual(retirement.value);
      const {exclude,...rest}=rule;
      expect(exclude).toBeDefined();
      return rest;
    });
    const scopeCorrected=correctedRules.map(rule=>{
      if(rule.eventId==="camdenMarket"){
        expect(rule.hoursByDate).toBeUndefined();
        return {...rule,hoursByDate:{"2027-01-01":{opens:"12:00",closes:"18:00"}}};
      }
      if(rule.eventId==="capitalCarbootSunday"){
        expect(rule.from).toBe("2027-02-01");
        expect(rule.until).toBe("2027-11-30");
        expect(rule.exclude).toEqual({dates:["2027-03-28","2027-08-29"]});
        const {from,until,...rest}=rule;
        expect(from).toBeDefined();
        expect(until).toBeDefined();
        return {...rest,exclude:{dates:["2027-01-03","2027-03-28","2027-08-29","2027-12-26"]}};
      }
      if(rule.eventId==="ruislipDuckPondMarket"){
        expect(rule.exclude).toEqual({months:[1]});
        return {...rule,exclude:{dates:["2027-01-03"]}};
      }
      if(rule.eventId==="chaltonStreetMarket"){
        expect(rule.overrides).toBeUndefined();
        return {...rule,overrides:{name:"Chalton Street Market (Mon/Tue trial — check council)"}};
      }
      if(rule.eventId==="southHarrowIndoorMarket"){
        expect(rule.overrides).toBeUndefined();
        const record=json("docs/research/evidence/metadata/2026-12-10-borough-91.json").normalRuleGeographyRecords[0];
        expect(record.eventId).toBe(rule.eventId);
        expect(record.geography.location).toBe("Northolt Road, South Harrow, London (check entrance postcode)");
        const venue=json("docs/research/evidence/metadata/2026-12-10-venue-93.json").normalRuleGeographyRecords[0];
        expect(venue.eventId).toBe(rule.eventId);
        expect(venue.geography.location).toBe(record.geography.location);
        expect(venue.geography.borough).toEqual(record.geography.borough);
        return {...rule,overrides:{location:record.geography.location,link:"https://www.visitlondon.com/things-to-do/place/607585-south-harrow-market",geography:venue.geography}};
      }
      if(rule.eventId==="carBoot"){
        expect(rule.from).toBe("2027-05-01");
        return {...rule,from:"2027-02-07"};
      }
      if(rule.eventId==="lloydParkMarket"){
        expect(rule.overrides).toBeUndefined();
        return {...rule,overrides:{name:"Lloyd Park Market (Sunday: hot food stalls only)"}};
      }
      if(rule.eventId==="richmondDuckPondMarket"){
        expect(rule.days).toEqual({"0":{opens:"10:30",closes:"16:00",approximate:true},"6":{opens:"10:30",closes:"16:00",approximate:true}});
        return {...rule,days:{"0":{variable:true},"6":{variable:true}}};
      }
      return rule;
    });
    expect(scopeCorrected.sort(byId)).toEqual([...calendarData.normalSchedules].sort(byId));
    expect(productionIds.size).toBe(328);
    expect([...productionIds].every(id=>Object.hasOwn(eventCatalog,id))).toBe(true);
    expect(db.inventory.counts).toEqual({productionIds:328,explicitOccurrences:622,normalRules:161,candidates:324,complete:287,partial:18,held:19});
    unique(dated.map(e=>e.date+"|"+e.eventId));
  });
  test("all staged identities, crosswalk, dispositions, baseline gaps and archival links retained",()=>{
    const staged=json(db.inventory.stagingPath).records;
    expect([...candidateKeys].sort()).toEqual(staged.map(c=>c.key).sort());
    expect(candidateKeys.size).toBe(324);
    for(const c of db.inventory.candidates) {
      expect(pointer({records:staged},c.stagingPointer).key).toBe(c.key);
      expect(c.evidencePaths.length).toBeGreaterThan(0);
      expect(c.evidencePaths.every(p=>archivePaths.has(p))).toBe(true);
      expect(c.productionIds.every(id=>productionIds.has(id))).toBe(true);
      if(c.recordedDisposition==="Held") expect(c.review).not.toBeNull();
      else expect(c.productionIds.length).toBeGreaterThan(0);
    }
    for(const p of db.inventory.production){
      expect(p.evidencePaths.length).toBeGreaterThan(0);
      expect(p.evidencePaths.every(path=>archivePaths.has(path))).toBe(true);
      expect(p.candidateKeys.sort()).toEqual(db.inventory.candidates.filter(c=>c.productionIds.includes(p.id)).map(c=>c.key).sort());
    }
    const queue=json(db.inventory.followupPath);
    expect(db.inventory.candidates.filter(c=>c.review).map(c=>c.key).sort()).toEqual(queue.pending.map(c=>c.key).sort());
    expect(db.inventory.baselineReview.map(p=>p.productionId).sort()).toEqual(queue.baseline.map(p=>p.productionId).sort());
  });
  test("every structured verification manifest appears exactly once",()=>{
    const expected=db.archiveIndex.archives.filter(a=>a.kind==="verification-json");
    expect(expected).toHaveLength(51);
    expect(db.manifests.map(m=>m.archive.path).sort()).toEqual(expected.map(a=>a.path).sort());
    unique(db.manifests.map(m=>m.archive.path));
  });
  test.each(db.batches.map((batch,i)=>[i+1,batch]))("batch %i deterministically preserves archived records, identities and links",(_n,batch)=>{
    for(const m of batch.manifests){
      const archive=db.archiveIndex.archives.find(a=>a.path===m.archive.path);
      const content=load(archive.path);
      expect(hash(content)).toBe(archive.blobSha);
      expect(m.archive.blobSha).toBe(archive.blobSha);
      const expected=migrateLegacyManifest(archive,JSON.parse(content),db.inventory);
      expect(JSON.stringify(m)===JSON.stringify(expected)).toBe(true);
      unique(m.records.map(r=>r.id));unique(m.observations.map(o=>o.id));unique(m.claims.map(c=>c.id));unique(m.decisions.map(d=>d.id));
      const records=new Set(m.records.map(r=>r.id)), obs=new Set(m.observations.map(o=>o.id)), sources=new Set(m.sources.map(s=>s.id));
      for(const o of m.observations){
        expect(records.has(o.id)).toBe(true);
        expect(o.sourceId===null||sources.has(o.sourceId)).toBe(true);
        expect(o.verificationState).toBe("historical-reported-unreviewed");
        if(o.consultation.value===null) expect(o.consultation.precision).toBe("unknown");
      }
      for(const c of m.claims){
        expect(records.has(c.recordId)).toBe(true);
        expect(c.observationId===null||obs.has(c.observationId)).toBe(true);
        expect(c.reviewRequired).toBe(true);
        expect(c.relation).toBe("not-assessed");
      }
      for(const d of m.decisions){
        expect(records.has(d.recordId)).toBe(true);
        expect(d.resolvedObservationIds.every(id=>obs.has(id))).toBe(true);
      }
    }
  });
  test("all archived Markdown notes and large research files retain headings and URL locators",()=>{
    const expected=db.archiveIndex.archives.filter(a=>a.path.endsWith(".md"));
    const documents=db.markdown.flatMap(x=>x.documents);
    expect(documents.map(d=>d.archive.path).sort()).toEqual(expected.map(a=>a.path).sort());
    for(const d of documents){
      const content=load(d.archive.path);
      const lines=content.split("\n");
      expect(hash(content)).toBe(d.archive.blobSha);
      expect(lines).toHaveLength(d.lineCount);
      for(const h of d.headings) expect(lines[h.line-1]).toContain(h.title);
      for(const l of d.links) expect(lines[l.line-1].slice(l.column-1).startsWith(l.url)).toBe(true);
    }
  });
  test("five curated pilots retain source references, contradictions, unknowns and decisions",()=>{
    const pilot=db.curated.find(x=>x.events.length===5);
    expect(pilot.events.map(e=>e.candidateKey).sort()).toEqual(["crook-log","giant-london-flea","judys-blackheath","canary-wharf-winter-lights","seven-sisters"].sort());
    const sources=new Set(pilot.sources.map(s=>s.id)), claims=new Map(pilot.claims.map(c=>[c.id,c]));
    unique(pilot.claims.map(c=>c.id));unique(pilot.decisions.map(d=>d.id));
    for(const event of pilot.events){
      expect(candidateKeys.has(event.candidateKey)).toBe(true);
      expect(productionIds.has(event.productionId)).toBe(true);
      expect(pilot.venues.some(v=>v.id===event.venueId)).toBe(true);
      expect(pilot.organisations.some(o=>o.id===event.organiserId)).toBe(true);
    }
    for(const item of [...pilot.claims,...pilot.accessAttempts]){
      for(const ref of item.evidenceRefs){
        expect(archivePaths.has(ref.path)).toBe(true);
        expect(ref.sourceIds.every(id=>sources.has(id))).toBe(true);
        if(ref.pointer!==undefined) expect(pointer(json(ref.path),ref.pointer)).not.toBeUndefined();
        else expect(ref.lineStart>=1&&ref.lineEnd>=ref.lineStart&&ref.lineEnd<=load(ref.path).split("\n").length).toBe(true);
      }
    }
    for(const d of pilot.decisions){
      expect(d.claimIds.length).toBeGreaterThan(0);
      expect(d.claimIds.every(id=>claims.has(id))).toBe(true);
      if(d.status==="selected") expect(d.claimIds.some(id=>claims.get(id).relation==="supports")).toBe(true);
    }
    expect(pilot.claims.some(c=>c.candidateKey==="giant-london-flea"&&c.relation==="contradicts")).toBe(true);
    expect(pilot.decisions.some(d=>d.candidateKey==="canary-wharf-winter-lights"&&d.field==="hours"&&d.status==="unknown"&&d.selectedValue===null)).toBe(true);
    expect(pilot.decisions.some(d=>d.candidateKey==="seven-sisters"&&d.status==="held"&&d.selectedValue===null)).toBe(true);
    expect(pilot.accessAttempts.find(a=>a.candidateKey==="crook-log").sourceId).toBeNull();
  });
  test("original pilot selections match the value, field, identity and scope of a supporting claim",()=>{
    const pilot=json("docs/research/evidence/2027/curated/pilot.json");
    const claims=new Map(pilot.claims.map(c=>[c.id,c]));
    for(const decision of pilot.decisions.filter(d=>d.status==="selected")){
      const support=decision.claimIds.map(id=>claims.get(id)).filter(c=>
        c.relation==="supports"&&c.candidateKey===decision.candidateKey&&
        c.productionId===decision.productionId&&c.field===decision.field);
      expect(support.map(c=>({scope:c.scope,value:c.normalizedValue}))).toContainEqual({
        scope:decision.scope,value:decision.selectedValue
      });
    }
    for(const decision of pilot.decisions.filter(d=>d.status!=="selected")){
      expect(["unknown","held"]).toContain(decision.status);
      expect(typeof decision.nextReview).toBe("string");
      expect(decision.nextReview.trim().length).toBeGreaterThan(0);
    }
  });
  test("original pilot retains the precise source authority and unresolved qualifications",()=>{
    const pilot=json("docs/research/evidence/2027/curated/pilot.json");
    const claim=id=>pilot.claims.find(c=>c.id===id);
    const decision=id=>pilot.decisions.find(d=>d.id===id);
    const source=id=>pilot.sources.find(s=>s.id===id);
    for(const s of pilot.sources){
      expect(s.id).toBe("source:"+s.url);
      expect(["http:","https:"]).toContain(new URL(s.url).protocol);
      expect(s.publisher).toBeTruthy();
      expect(s.type).toBeTruthy();
      expect(["primary-event","official-location","official-holiday-calendar"]).toContain(s.authority);
    }
    expect(pilot.accessAttempts.find(a=>a.id==="attempt:crook-log:former-url")).toMatchObject({
      sourceId:null,recordedOutcome:"404-reported-url-not-preserved",consultation:{value:"2026-12-01",precision:"day"}
    });
    expect(claim("claim:crook-log:jan-trade:v1").normalizedValue).toEqual({tradeFrom:"09:00",publicFrom:"10:00"});
    expect(decision("decision:crook-log:later-hours:v1").status).toBe("unknown");
    expect(claim("claim:giant-london-flea:malformed-jan:v1").relation).toBe("contradicts");
    expect(claim("claim:giant-london-flea:malformed-march:v1").relation).toBe("contradicts");
    expect(decision("decision:giant-london-flea:march:v1").status).toBe("held");
    expect(decision("decision:judys-blackheath:borough:v1")).toMatchObject({
      selectedValue:"Greenwich",claimIds:expect.arrayContaining(["claim:judys-blackheath:borough-staging:v1"])
    });
    expect(decision("decision:canary-wharf-winter-lights:hours:v1")).toMatchObject({status:"unknown",selectedValue:null});
    expect(claim("claim:seven-sisters:holiday-hours:v1").scope.kind).toBe("exception");
    expect(source("source:https://www.gov.uk/bank-holidays").authority).toBe("official-holiday-calendar");
    expect(decision("decision:seven-sisters:festive-hold:v1")).toMatchObject({status:"held",selectedValue:null});
    expect(claim("claim:seven-sisters:festive-unknown:v1").relation).toBe("does-not-establish");
  });
  test("all curated batches preserve valid references, distinct IDs and explicit scope",()=>{
    unique(db.curated.flatMap(b=>b.claims.map(c=>c.id)));
    unique(db.curated.flatMap(b=>b.decisions.map(d=>d.id)));
    const docs=new Map();
    const archived=path=>{
      if(!docs.has(path)) docs.set(path,path.endsWith(".json")?json(path):load(path).split("\n"));
      return docs.get(path);
    };
    for(const batch of db.curated){
      const claims=new Map(batch.claims.map(c=>[c.id,c]));
      const sources=new Set(batch.sources.map(s=>s.id));
      for(const event of batch.events){
        expect(productionIds.has(event.productionId)).toBe(true);
        expect(event.candidateKey===null||candidateKeys.has(event.candidateKey)).toBe(true);
        expect(batch.venues.some(v=>v.id===event.venueId)).toBe(true);
        expect(event.organiserId===null||batch.organisations.some(o=>o.id===event.organiserId)).toBe(true);
      }
      for(const item of [...batch.claims,...batch.accessAttempts]){
        for(const ref of item.evidenceRefs){
          expect(archivePaths.has(ref.path)).toBe(true);
          expect(ref.sourceIds.every(id=>sources.has(id))).toBe(true);
          if(ref.pointer!==undefined) expect(pointer(archived(ref.path),ref.pointer)).not.toBeUndefined();
          else expect(ref.lineStart>=1&&ref.lineEnd>=ref.lineStart&&ref.lineEnd<=archived(ref.path).length).toBe(true);
        }
      }
      for(const d of batch.decisions){
        expect(d.claimIds.length).toBeGreaterThan(0);
        expect(d.claimIds.every(id=>claims.has(id))).toBe(true);
        expect(d.scope.year).toBe(2027);
        if(d.status==="selected"){
          expect(d.claimIds.some(id=>claims.get(id).relation==="supports")).toBe(true);
          const p=db.inventory.production.find(p=>p.id===d.productionId);
          if(d.field==="dates"&&Array.isArray(d.selectedValue)) expect(d.selectedValue.every(date=>p.explicitOccurrences.some(e=>e.date===date))).toBe(true);
          if(d.field==="recurrence") expect(d.selectedValue).toEqual(p.normalRule.days);
        }
      }
    }
  });
  test("date and rule coverage reports show gaps rather than treating linked archives as reviewed facts",()=>{
    const occurrences=occurrenceEvidenceCoverage(db), rules=normalRuleEvidenceCoverage(db);
    expect(occurrences).toHaveLength(622);
    expect(rules).toHaveLength(161);
    expect(occurrences.filter(c=>c.dates==="selected").length).toBeGreaterThanOrEqual(323);
    expect(rules.filter(c=>c.recurrence==="selected")).toHaveLength(160);
    expect(rules.find(c=>c.productionId==="foodSt").recurrence).toBe("held");
    expect(occurrences.find(c=>c.productionId==="ageExchangeBookSale").hours).toBe("unknown");
    expect(rules.find(c=>c.productionId==="barnesFarmers").admission).toBe("unknown");
    // All explicit slots now have a disposition; unknown and held remain unresolved.
    expect(occurrences.every(c=>c.missingFields.length===0)).toBe(true);
    expect(occurrences.some(c=>Object.values(c).includes("unknown"))).toBe(true);
    expect(occurrences.some(c=>c.dates==="held")).toBe(true);
    // Prove missing coverage remains detectable when a reviewed batch is absent.
    const baseline={...db,curated:db.curated.filter(b=>b.batch!=="field-dated-market-reconciliation")};
    expect(occurrenceEvidenceCoverage(baseline).some(c=>c.missingFields.length>0)).toBe(true);
    expect(exportEvidence(db,"occurrences")).toEqual(occurrences);
    expect(exportEvidence(db,"rules")).toEqual(rules);
  });
  test("six recurring market groups preserve source-specific conflict and unknowns",()=>{
    const groups=db.curated.filter(b=>["independent-market-batch","four-borough-street-market-batch","weekly-market-batch-three","monthly-community-market-batch","farmers-market-operator-batch","council-community-market-batch"].some(n=>b.batch==="2027-"+n+"-2026-12-02"));
    expect(groups).toHaveLength(6);
    expect(groups.flatMap(g=>g.events)).toHaveLength(84);
    unique(groups.flatMap(g=>g.events.map(e=>e.productionId)));
    const claims=groups.flatMap(g=>g.claims),decisions=groups.flatMap(g=>g.decisions);
    expect(claims).toHaveLength(544);
    expect(decisions).toHaveLength(514);
    expect(claims.find(c=>c.candidateKey==="LFM-Ealing"&&c.relation==="contradicts").normalizedValue).toBe("The Avenue W13 8PH");
    expect(decisions.find(d=>d.candidateKey==="LFM-Ealing"&&d.field==="venue").selectedValue).toBe("Leeland Road, W13 9HH");
    expect(claims.some(c=>c.candidateKey==="south-woodford"&&c.relation==="contradicts")).toBe(true);
    expect(claims.some(c=>c.candidateKey==="walthamstow-saturday-social"&&c.relation==="contradicts")).toBe(true);
    expect(decisions.find(d=>d.candidateKey==="crystal-palace-carboot"&&d.field==="admission").selectedValue.excludedTradeOption.eligibility).toBe("dealer VIP only");
    expect(decisions.find(d=>d.candidateKey==="calthorpe-flea"&&d.field==="recurrenceOrdinal").selectedValue).toBe(3);
    expect(decisions.find(d=>d.candidateKey==="calthorpe-flea"&&d.field==="admission").status).toBe("unknown");
    expect(decisions.find(d=>d.candidateKey==="queens-crescent"&&d.field==="hours").status).toBe("unknown");
    expect(decisions.filter(d=>d.field==="exceptions").every(d=>d.status==="held")).toBe(true);
    expect(decisions.filter(d=>d.field==="borough").every(d=>d.status==="unknown")).toBe(true);
  });
  test("eight dated event batches preserve programme boundaries and edition-specific qualifications",()=>{
    const names=["autumn-fairs-open-studios","civic-celebrations-gallery-gardens","community-cultural-festivals","food-drink-garden-shows","hobbies-motoring-wellbeing","independent-spring-events","spring-consumer-collecting-shows","vintage-antiques-collectors-fairs"];
    const groups=db.curated.filter(b=>names.includes(b.batch));
    expect(groups).toHaveLength(8);
    expect(groups.flatMap(g=>g.events)).toHaveLength(70);
    expect(new Set(groups.flatMap(g=>g.events.map(e=>e.productionId))).size).toBe(69);
    const claims=groups.flatMap(g=>g.claims),decisions=groups.flatMap(g=>g.decisions);
    expect(claims).toHaveLength(691);
    expect(decisions).toHaveLength(550);
    expect(new Set(decisions.filter(d=>d.field==="dates"&&d.status==="selected").flatMap(d=>d.selectedValue.map(date=>d.productionId+"|"+date))).size).toBe(169);
    const find=(key,slug)=>decisions.find(d=>d.id==="decision:"+key+":"+slug+":v1");
    expect(find("rhs-chelsea","members-access").selectedValue).toBe("RHS members only");
    expect(find("notting-hill-carnival","panorama-admission").status).toBe("unknown");
    expect(find("notting-hill-carnival","street-admission").selectedValue.amount).toBe(0);
    expect(find("wimbledon-homes-antiques","later-admission").status).toBe("unknown");
    expect(find("london-open-gardens","2027-06-05-hours").status).toBe("unknown");
    expect(find("baby-show-london","venue").scope.dates).toEqual(["2027-03-05","2027-03-06","2027-03-07"]);
    expect(find("baby-show-london","2027-10-22-venue").selectedValue).toContain("Olympia");
    expect(claims.find(c=>c.id==="claim:dulwich-beer-cider-festival:conflict-0:v1").rawValue).toContain("11:00 metadata");
    expect(claims.find(c=>c.id==="claim:goldsmiths-fair:conflict-0:v1").normalizedValue).toEqual(["2027-09-27"]);
    expect(find("goldsmiths-fair","dates").selectedValue).not.toContain("2027-09-27");
    expect(find("london-gaming-market","admission").selectedValue.options.some(o=>o.amount===0&&o.eligibility.includes("13:30"))).toBe(true);
    expect(find("wembley-antiques","admission").status).toBe("unknown");
  });
  test("remaining recurring rules retain all corrections and cautious historical selections",()=>{
    const rules=normalRuleEvidenceCoverage(db);
    expect(rules.every(r=>r.recurrence==="selected"||r.recurrence==="held")).toBe(true);
    const claims=db.curated.flatMap(b=>b.claims),decisions=db.curated.flatMap(b=>b.decisions);
    expect(decisions.find(d=>d.id==="decision:actonGeneralMarket:limits:v2").selectedValue.from).toBe("2027-01-27");
    expect(decisions.find(d=>d.id==="decision:brixtonVillageMarketRow:hours:v2").selectedValue[0].closes).toBe("24:00");
    expect(claims.find(c=>c.id==="claim:brixtonVillageMarketRow:trader-close:v2").normalizedValue.closes).toBe("23:30");
    expect(Object.keys(decisions.find(d=>d.id==="decision:seven-sisters-rule:limits:v2").selectedValue.hoursByDate)).toHaveLength(5);
    expect(decisions.find(d=>d.id==="decision:foodSt:recurrence:v2").status).toBe("held");
    expect(decisions.find(d=>d.id==="decision:carBoot:explicit-dates:v2").selectedValue).toEqual(["2027-02-07","2027-03-07","2027-04-04"]);
    expect(decisions.find(d=>d.id==="decision:maltbyStreetMarket:explicit-hours:v2").status).toBe("unknown");
    expect(decisions.find(d=>d.id==="decision:surbiton-farmers:explicit-dates:v2").selectedValue).toEqual(["2027-01-16"]);
  });
  test("baseline fair evidence retains public-date and preview boundaries, historical conflicts and unknowns",()=>{
    const groups=db.curated.filter(b=>b.batch?.startsWith("baseline-fairs-"));
    expect(groups).toHaveLength(4);
    expect(groups.flatMap(g=>g.events)).toHaveLength(13);
    const decisions=groups.flatMap(g=>g.decisions), claims=groups.flatMap(g=>g.claims);
    const find=(id,field,status)=>decisions.find(d=>d.productionId===id&&d.field===field&&(!status||d.status===status));
    expect(decisions.filter(d=>d.field==="dates"&&d.status==="selected").flatMap(d=>d.scope.dates)).toHaveLength(72);
    expect(decisions.filter(d=>d.field==="dates"&&d.status==="held").flatMap(d=>d.scope.dates)).toHaveLength(22);
    expect(find("openArtShow","dates","held").scope.dates).toHaveLength(6);
    expect(find("affordableArtFair","dates","held").scope.dates).toHaveLength(15);
    expect(find("britishArtFair","dates","held").scope.dates).toEqual(["2027-09-23"]);
    expect(claims.find(c=>c.id==="claim:britishArtFair:baseline-competing-range:v1").normalizedValue.through).toBe("2027-09-27");
    expect(find("treasureHouseFair","admission").selectedValue.amountGBP).toBe(100);
    expect(find("localMakers","admission").selectedValue.amountGBP).toBe(0);
    expect(find("kensingtonAntiques","hours").selectedValue).toBe("10:00–15:00");
    expect(find("londonArtFair","admission").status).toBe("unknown");
  });
  test("generated reports distinguish archive links from reviewed claims",()=>{
    const summary=databaseSummary(db), coverage=evidenceCoverage(db), sources=evidenceSources(db);
    expect(summary.migratedVerificationManifests).toBe(51);
    expect(summary.historical.records).toBe(1423);
    expect(summary.historical.observations).toBe(932);
    expect(summary.historical.claims).toBe(1484);
    expect(summary.historical.decisions).toBe(457);
    expect(summary.historical.unclassifiedClaims).toBe(1103);
    expect(summary.curatedClaims).toBeGreaterThanOrEqual(2099);
    expect(summary.curatedDecisions).toBeGreaterThanOrEqual(1863);
    expect(summary.curatedCandidateKeys).toBeGreaterThanOrEqual(246);
    expect(summary.curatedProductionIds).toBeGreaterThanOrEqual(266);
    expect(summary.productionWithArchiveLink).toBe(328);
    expect(summary.candidatesWithArchiveLink).toBe(324);
    expect(coverage).toHaveLength(652);
    unique(sources.map(s=>s.id));
    expect(eventHistory(db,"crookLogAntiques").curatedClaims.length).toBeGreaterThan(0);
    expect(eventHistory(db,"not-an-event")).toBeNull();
    expect(exportEvidence(db,"observations")).toHaveLength(932);
    expect(toCsv([{value:"=1+1",note:'quoted "text"'}])).toContain('"\'=1+1"');
    expect(toCsv([{value:"a,b"}])).toContain('"a,b"');
    expect(()=>exportEvidence(db,"invalid")).toThrow();
  });
});
