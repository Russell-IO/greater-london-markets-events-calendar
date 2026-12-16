// Historical inventory is generated from the canonical records; do not duplicate source facts.
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {readEvidenceDatabase} from "./database.js";
import {identityCoverage,heldFieldCoverage,legacyReferenceReview,observationReview,unclassifiedReview} from "./completeness.js";
import {readAtomicReviews,atomicReviewCoverage} from "./atomicReview.js";
import {readAttributionReviews,factAttribution} from "./factAttribution.js";
import {readSourceRoleReviews,archivedSourceRegistry,sourceRegistrySummary} from "./sourceRegistry.js";
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims} from "./publishedClaimAudit.js";
const unique=xs=>[...new Set(xs)].sort();
const tally=(xs,fn)=>xs.reduce((a,x)=>{const k=fn(x);a[k]=(a[k]??0)+1;return a;},{});
const accessLimitation=/fail|blocked|inaccess|\b(?:403|404|429|502)\b|no readable|zero (?:readable )?lines|not retriev|timeout|unavailable|challenge|restricted|login-redirect|unreadable|empty direct|indexed only|search-result-only|indexed snippet/i;
export function historicalGapInventory(db,{staging,liveIds,atomic,overlays,sourceRoles,verificationPaths}){
 const indexed=db.archiveIndex.archives.filter(a=>a.kind==="verification-json").map(a=>a.path);
 const imported=db.manifests.map(m=>m.archive.path);
 if(new Set(imported).size!==imported.length)throw Error("Duplicate historical manifest");
 const candidates=db.inventory.candidates.map(c=>({candidateKey:c.key,productionIds:c.productionIds,disposition:c.recordedDisposition,archivePaths:c.evidencePaths,stagingPointer:c.stagingPointer,trackerLine:c.trackerLine,review:c.review??null,accounted:identityCoverage(db).find(r=>r.kind==="candidate"&&r.key===c.key)?.accounted??false}));
 const held=heldFieldCoverage(db);
 const observations=db.manifests.flatMap(m=>m.observations.map(o=>({...o,archive:m.archive.path})));
 const accessLimitations=observations.filter(o=>accessLimitation.test(String(o.recordedOutcome))).map(o=>({id:o.id,archive:o.archive,pointer:o.origin.pointer,sourceId:o.sourceId,subject:o.subject,recordedOutcome:o.recordedOutcome,consultation:o.consultation}));
 const sourceOnlyReferences=legacyReferenceReview(db).filter(r=>r.status!=="mapped-original-observation");
 const metadataGaps=observationReview(db).filter(r=>r.reviewReasons.length);
 const attribution=factAttribution(db,atomic,overlays);
 const unresolvedAttribution=attribution.filter(r=>["unassigned","ambiguous-production"].includes(r.status));
 const unreviewedNarratives=unclassifiedReview(db).filter(r=>r.status==="needs-narrative-review");
 const unreviewedAtomic=atomicReviewCoverage(db,atomic).filter(r=>!r.review);
 const originalIds=db.inventory.production.map(p=>p.id);
 const missingHeldFields=held.filter(r=>r.status==="missing");
 const unimported=unique([...indexed,...verificationPaths].filter(path=>!imported.includes(path)));
 const unaccounted=candidates.filter(c=>!c.accounted);
 const sourceRegistry=archivedSourceRegistry(db,sourceRoles);
 // These heading locations are leads for scope review, NOT individual excluded events or proof of consultation.
 const negativeSectionLeads=db.markdown.flatMap(index=>index.documents.flatMap(doc=>doc.headings.filter(h=>/exclu|negative|unavailable|failed|not add|not publish|duplicate|scope decision|hold/i.test(h.title)).map(h=>({archive:doc.archive.path,blobSha:doc.archive.blobSha,line:h.line,heading:h.title}))));
 return {year:2027,archiveSnapshot:db.archiveIndex.snapshotCommit,summary:{
  candidates:candidates.length,stagedKeys:staging.records.length,candidateDispositions:tally(candidates,c=>c.disposition),unaccountedCandidates:unaccounted.length,
  scheduledIdentities:liveIds.length,newScheduledIds:liveIds.filter(id=>!originalIds.includes(id)),removedScheduledIds:originalIds.filter(id=>!liveIds.includes(id)),
  stagingKeysNotInInventory:staging.records.filter(r=>!candidates.some(c=>c.candidateKey===r.key)).map(r=>r.key),
  indexedVerificationManifests:indexed.length,importedVerificationManifests:imported.length,unimportedVerificationPaths:unimported.length,
  heldCandidates:db.heldCandidates.length,heldFieldSlots:held.length,missingHeldFields:missingHeldFields.length,
  historicalObservations:observations.length,observationMetadataGaps:metadataGaps.length,recordedAccessLimitations:accessLimitations.length,sourceOnlyOrUnresolvedReferences:sourceOnlyReferences.length,
  unreviewedNarratives:unreviewedNarratives.length,unreviewedAtomic:unreviewedAtomic.length,unresolvedAttribution:unresolvedAttribution.length,negativeSectionLeads:negativeSectionLeads.length,
  sourceRegistry:sourceRegistrySummary(sourceRegistry)},
  candidates,accessLimitations,sourceOnlyReferences,metadataGaps,missingHeldFields,unreviewedNarratives,unreviewedAtomic,unresolvedAttribution,unimportedVerificationPaths:unimported,negativeSectionLeads,
  note:"An archived negative outcome is already preserved, not necessarily an evidence gap. URL-only references and heading leads are not consultations. Known unknowns are not fresh verification or missing records."};
}
export function readHistoricalGapInventory(root){
 const db=readEvidenceDatabase(root),staging=JSON.parse(readFileSync(join(root,"docs/research/2027-event-staging-register.json"),"utf8"));
 const live=publishedClaimInventory();
 const liveIds=unique(live.claims.map(r=>r.productionId));
 const verificationPaths=readdirSync(join(root,"docs/research/verification")).filter(n=>n.startsWith("2027-")&&n.endsWith(".json")).map(n=>"docs/research/verification/"+n);
 return historicalGapInventory(db,{staging,liveIds,atomic:readAtomicReviews(root),overlays:readAttributionReviews(root),sourceRoles:readSourceRoleReviews(root),verificationPaths});
}
export function currentPublishedGaps(root){
 return auditPublishedClaims(publishedClaimInventory(),readPublishedChecks(root)).summary;
}
