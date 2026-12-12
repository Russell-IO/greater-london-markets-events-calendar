// App-authenticated verification correlation drill; strict read-only hosted audit.
// No state branch or candidate PR writes, no production deployment.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";
import {createVerificationDispatcher} from "./cutoverVerificationDispatch.js";
import {createArtifactReader} from "./cutoverArtifactReader.js";
import {normalizePrivacy} from "./cutoverHostedEvidence.js";
const report={schemaVersion:1,scope:"Dedicated App read-only privacy dispatch, exact actor and correlation recovery",status:"failed"};
try{
 const env=process.env,actorId=Number(env.CUTOVER_APP_ACTOR_ID);
 if(env.GITHUB_REPOSITORY!=="SachinKainth/greater-london-markets-events-calendar"||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.CUTOVER_ARMED==="calendar-2027"||!Number.isSafeInteger(actorId)||actorId<=0)throw Error("Invalid drill context");
 const requestId=createHash("sha256").update("cutover-app-drill:"+env.GITHUB_RUN_ID+":"+env.GITHUB_RUN_ATTEMPT).digest("hex");
 const dispatcher=createVerificationDispatcher({token:env.GH_TOKEN}),reader=createArtifactReader({token:env.GH_TOKEN});
 const intent={kind:"privacy",workflowSha:env.GITHUB_SHA,requestId};
 const ticket=await dispatcher.dispatch(intent);
 await dispatcher.wait({...ticket,actorId},{timeoutMs:6*60*1000});
 let recovered=null;
 for(const delay of [0,1000,2000,4000,8000]){
  if(delay)await sleep(delay);
  recovered=await dispatcher.recover({...intent,actorId,notBefore:ticket.notBefore});
  if(recovered)break;
 }
 if(recovered?.runId!==ticket.runId)throw Error("Correlated App run not recovered");
 const evidence=await reader.read({...ticket,now:new Date()});
 const privacy=normalizePrivacy(evidence.report,env.GITHUB_SHA);
 if(privacy.status!=="passed")throw Error("Privacy proof not passed");
 Object.assign(report,{status:"passed",actorId,requestId,runId:ticket.runId,evidence:evidence.evidence});
}catch{report.error="App dispatch, actor, correlation or artifact verification failed; inspect exact workflow runs";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
