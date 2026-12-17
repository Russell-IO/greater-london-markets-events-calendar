// Bounded two-stage monitoring. Raw robots bytes remain in this invocation.
// No retries, redirect following, scheduler or automatic terms approval.
import {setTimeout as sleep} from "node:timers/promises";
import {pilotDisposition} from "./sourceMonitoringDetector.js";
import {deriveMonitoringApproval} from "./sourceMonitoringAccess.js";
import {retrieveMonitoringRobots} from "./sourceMonitoringRobotsRetrieval.js";
import {monitorOneSource} from "./sourceMonitoringPipeline.js";

export async function monitorSourceWithRobots(input){
 const {config,sourceId,terms,robotsTerms,runStartedAt,clock=Date.now,wait=sleep}=input;
 const now=clock();
 const disposition=pilotDisposition(config,sourceId,new Date(now).toISOString().slice(0,10));
 if(disposition!=="candidate-requires-access-check")return {status:"skipped",reason:disposition};
 if(typeof wait!=="function"||!Number.isSafeInteger(runStartedAt)||runStartedAt>now)throw Error("Invalid monitoring sequence context");
 const url=sourceId.slice(7);
 const robotsUrl=new URL(url).origin+"/robots.txt";
 // Do not spend a robots request if source terms already prohibit access.
 const initial=deriveMonitoringApproval({config,sourceId,url,kind:"source",terms,robots:null,now});
 if(initial.reason!=="robots-review-unavailable")return monitorOneSource({...input,clock,robots:null,robotsCheck:null});
 const robots=await retrieveMonitoringRobots({...input,clock,terms:robotsTerms});
 const checkedAt=clock();
 const decision=deriveMonitoringApproval({config,sourceId,url,kind:"source",terms,robots,now:checkedAt});
 const robotsCheck={
  url:robotsUrl,checkedAt,kind:robots.kind,status:robots.status??null,
  reason:robots.reason??(decision.allowed?"robots-permitted":decision.reason),
  rawDigest:robots.rawDigest??null
 };
 if(decision.allowed){
  // Use completion time conservatively; transport still checks the actual
  // ledger under its exclusive lease. Never wait past run/approval expiry.
  const spacing=config.budget.minHostSpacingSeconds*1000;
  const earliest=robots.retrievedAt+spacing;
  const deadline=Math.min(runStartedAt+config.budget.maxRunMinutes*60000,decision.approval.expiresAt);
  if(earliest>checkedAt&&earliest<deadline)await wait(earliest-checkedAt);
 }
 return monitorOneSource({...input,clock,robots,robotsCheck});
}
