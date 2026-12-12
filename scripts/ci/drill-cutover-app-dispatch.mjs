// App-authenticated verification correlation drill; strict read-only hosted audit.
// No state branch or candidate PR writes, no production deployment.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {createVerificationDispatcher} from "./cutoverVerificationDispatch.js";
import {createArtifactReader} from "./cutoverArtifactReader.js";
import {normalizePrivacy} from "./cutoverHostedEvidence.js";
const report={schemaVersion:1,scope:"Dedicated App read-only privacy dispatch, exact actor and correlation recovery",status:"failed",stage:"context"};
try{
 const env=process.env,actorId=Number(env.CUTOVER_APP_ACTOR_ID);
 if(env.GITHUB_REPOSITORY!=="SachinKainth/greater-london-markets-events-calendar"||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.CUTOVER_ARMED==="calendar-2027"||!Number.isSafeInteger(actorId)||actorId<=0)throw Error("Invalid drill context");
 const requestId=createHash("sha256").update("cutover-app-drill:"+env.GITHUB_RUN_ID+":"+env.GITHUB_RUN_ATTEMPT).digest("hex");
 const dispatcher=createVerificationDispatcher({token:env.GH_TOKEN}),reader=createArtifactReader({token:env.GH_TOKEN});
 const intent={kind:"privacy",workflowSha:env.GITHUB_SHA,requestId};
 report.stage="dispatch";report.requestId=requestId;report.actorId=actorId;
 const notBefore=new Date(Math.floor(Date.now()/1000)*1000).toISOString();
 let ticket;
 try{ticket=await dispatcher.dispatch(intent);}catch{
  // Never repeat a POST after an uncertain acknowledgement. Recover only
  // the exact new request and configured App identity.
  report.stage="dispatch-readback";
  for(const delay of [0,1000,2000,4000,8000]){
   if(delay)await sleep(delay);
   ticket=await dispatcher.recover({...intent,actorId,notBefore});if(ticket)break;
  }
  if(!ticket)throw Error("Dispatch acknowledgement unresolved");
 }
 report.runId=ticket.runId;report.stage="wait";
 await dispatcher.wait({...ticket,actorId},{timeoutMs:6*60*1000});
 report.stage="correlation";
 let recovered=null;
 for(const delay of [0,1000,2000,4000,8000]){
  if(delay)await sleep(delay);
  recovered=await dispatcher.recover({...intent,actorId,notBefore:ticket.notBefore});
  if(recovered)break;
 }
 if(recovered?.runId!==ticket.runId)throw Error("Correlated App run not recovered");
 report.stage="artifact";
 const evidence=await reader.read({...ticket,actorId,now:new Date()});
 report.stage="privacy";
 const privacy=normalizePrivacy(evidence.report,env.GITHUB_SHA);
 if(privacy.status!=="passed")throw Error("Privacy proof not passed");
 Object.assign(report,{status:"passed",stage:"completed",actorId,requestId,runId:ticket.runId,evidence:evidence.evidence});
}catch(error){
 // Only fixed error categories and field names are emitted, never raw API data,
 // request URLs, credentials, or arbitrary exception text.
 const message=error instanceof Error?error.message:"";
 const safe=/^(?:Dispatched run identity mismatch: (?:run-id|repository|head-repository|head-sha|head-branch|event|path|created-at|correlation|actor)(?:,(?:run-id|repository|head-repository|head-sha|head-branch|event|path|created-at|correlation|actor))*|Verification (?:GET|POST) HTTP [1-5][0-9]{2}|Verification (?:GET|POST) request failed; do not blindly retry dispatch|Verification workflow timed out|Verification workflow did not succeed|Invalid verification (?:response|ticket|timeout)|Incomplete verification (?:run listing|recovery listing)|Recovered verification identity mismatch|Ambiguous verification correlation|Main changed; verification must stop|Artifact metadata HTTP [1-5][0-9]{2}|Artifact request failed|Untrusted or unsuccessful evidence workflow|Missing or ambiguous report artifact|Evidence workflow not fresh: (?:started before dispatch second|completion precedes start|completion is in the future)|Unexpected artifact storage host|Artifact digest or size mismatch|Correlated App run not recovered|Dispatch acknowledgement unresolved|Privacy proof not passed)$/;
 report.error=safe.test(message)?message:"App dispatch, actor, correlation or artifact verification failed; inspect exact workflow runs";process.exitCode=1;
}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
