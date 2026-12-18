// Retrieve only the exact pilot robots URL with independent terms approval.
// No retries, sleeps, redirects, automatic permission, or persistent raw body.
// The caller retains a successful result in memory for the later source check.
import {deriveMonitoringApproval} from "./sourceMonitoringAccess.js";
import {resolveMonitoringAddresses} from "./sourceMonitoringDns.js";
import {retrieveMonitoringSource} from "./sourceMonitoringTransport.js";
import {pilotDisposition} from "./sourceMonitoringDetector.js";

const refused=reason=>({kind:"access-refused",reason});
const deferred=reason=>({kind:"budget-deferred",reason});

export async function retrieveMonitoringRobots({config,sourceId,terms,runId,runStartedAt,readLedger,withExclusiveLease,persistReservation,clock=Date.now,createResolver,request}){
 const now=clock();
 const disposition=pilotDisposition(config,sourceId,new Date(now).toISOString().slice(0,10));
 if(disposition!=="candidate-requires-access-check")return refused(disposition);
 if([readLedger,withExclusiveLease,persistReservation].some(f=>typeof f!=="function"))throw Error("Missing durable monitoring controls");
 const url=new URL(sourceId.slice(7)).origin+"/robots.txt";
 const access=deriveMonitoringApproval({config,sourceId,url,kind:"robots",terms,now});
 if(!access.allowed)return refused(access.reason);
 const context={config,sourceId,url,kind:"robots",approvals:[access.approval],runId,runStartedAt};
 const ledger=await readLedger();
 const dns=await resolveMonitoringAddresses({context,ledger,clock,createResolver});
 if(!dns.allowed)return ["request-budget","host-spacing","run-deadline","deferred"].includes(dns.reason)?deferred(dns.reason):refused(dns.reason);
 const result=await retrieveMonitoringSource({context:{...context,addresses:dns.addresses},withExclusiveLease,persistReservation,clock,request});
 if(result.kind!=="http")return result;
 const retrievedAt=clock();
 if(!Number.isSafeInteger(retrievedAt)||retrievedAt<now||retrievedAt>8640000000000000)return refused("invalid-clock");
 if(result.status!==200)return {kind:"http",status:result.status,sourceId,url,retrievedAt};
 // Only bounded, plain-text robots results may be passed to the evaluator.
 if(!/^text\/plain(?:\s*;|$)/i.test(result.contentType??"")||result.body.length>512000)
  return {kind:"invalid-response",reason:"invalid-robots-body"};
 return {...result,sourceId,url,retrievedAt};
}
