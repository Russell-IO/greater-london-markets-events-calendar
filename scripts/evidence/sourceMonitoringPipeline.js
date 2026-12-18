// Single-source orchestration. No scheduler, no automatic publication.
// Caller supplies trusted review records and durable ledger/evidence controls.
import {deriveMonitoringApproval} from "./sourceMonitoringAccess.js";
import {resolveMonitoringAddresses} from "./sourceMonitoringDns.js";
import {retrieveMonitoringSource} from "./sourceMonitoringTransport.js";
import {extractMonitoringSource} from "./sourceMonitoringExtractors.js";
import {prepareMonitoringEvidence} from "./sourceMonitoringEvidence.js";
import {pilotDisposition} from "./sourceMonitoringDetector.js";

export async function monitorOneSource({config,sourceId,terms,robots,robotsCheck=null,batches,report,runId,runStartedAt,readLedger,withExclusiveLease,persistReservation,appendEvidence,clock=Date.now,createResolver,request}){
 const now=clock();
 const disposition=pilotDisposition(config,sourceId,new Date(now).toISOString().slice(0,10));
 if(disposition!=="candidate-requires-access-check")return {status:"skipped",reason:disposition};
 if([readLedger,withExclusiveLease,persistReservation,appendEvidence].some(f=>typeof f!=="function"))throw Error("Missing durable monitoring controls");
 const url=sourceId.slice(7);
 const access=deriveMonitoringApproval({config,sourceId,url,kind:"source",terms,robots,now});
 let result;
 if(!access.allowed)result={kind:"access-refused",reason:access.reason};
 else{
  const context={config,sourceId,url,kind:"source",approvals:[access.approval],runId,runStartedAt};
  const ledger=await readLedger();
  const dns=await resolveMonitoringAddresses({context,ledger,clock,createResolver});
  if(!dns.allowed)result={kind:["request-budget","host-spacing","run-deadline","deferred"].includes(dns.reason)?"budget-deferred":"access-refused",reason:dns.reason};
  else{
   const retrieved=await retrieveMonitoringSource({context:{...context,addresses:dns.addresses},withExclusiveLease,persistReservation,clock,request});
   result={kind:retrieved.kind,status:retrieved.status,rawDigest:retrieved.rawDigest,reason:retrieved.reason};
   if(retrieved.kind==="http"&&retrieved.status===200)result.extraction=extractMonitoringSource(sourceId,retrieved);
  }
 }
 const prepared=prepareMonitoringEvidence({config,batches,report,sourceId,targetYear:2027,consultedAt:new Date(clock()).toISOString(),result,accessEvidence:access.evidence??null,robotsCheck});
 // CAS append must atomically retain the review lead and new baseline.
 // Never return a successful checkpoint before durable acknowledgement.
 if(prepared.changed&&await appendEvidence({expectedBatches:batches,...prepared,accessEvidence:access.evidence??null})!==true)throw Error("Monitoring evidence append not confirmed");
 return {status:"recorded",observation:prepared.observation,changed:prepared.changed};
}
