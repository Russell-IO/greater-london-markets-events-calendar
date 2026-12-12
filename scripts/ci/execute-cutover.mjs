// Production entry point. Never initializes the release state branch.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {CUTOVER} from "./cutoverPlan.js";
import {createCutoverStore} from "./cutoverStore.js";
import {runCutoverBatch} from "./cutoverRunner.js";
import {createNotificationOutbox} from "./cutoverNotificationOutbox.js";
import {createTerminalNotifier} from "./cutoverNotification.js";
import {createCutoverOperations} from "./cutoverOperations.js";
import {createVerificationJournal} from "./cutoverVerificationJournal.js";
import {executionConfig} from "./cutoverExecutionConfig.js";
import {createDirectResendTransport} from "./cutoverDirectResend.js";
import {createEmailDeliveryJournal} from "./cutoverEmailDeliveryJournal.js";
import {createTerminalEvidenceReader,terminalEvidenceLines} from "./cutoverTerminalEvidence.js";
import {createDeploymentEvidenceStore} from "./cutoverDeploymentEvidenceStore.js";
const report={schemaVersion:1,scope:"2027 cutover controller",status:"failed"};
try{
 const env=process.env,config=executionConfig(env);
 // Cron has no year field. Later years are not authorized by this schedule.
 const scheduled=env.GITHUB_EVENT_NAME==="schedule";
 const now=Date.now();
 if(!config.armed||(scheduled&&(now<Date.parse(CUTOVER.start)||now>=Date.parse("2027-01-04T00:00:00Z")))){
  report.status="not-authorized";
 }else{
  const token=env.GH_TOKEN;
  const store=createCutoverStore({token});
  const journal=createVerificationJournal({token});
  const record=createDeploymentEvidenceStore({token});
  const send=createDirectResendTransport({token:env.CUTOVER_RESEND_TOKEN,sender:env.CUTOVER_EMAIL_SENDER,recipient:env.CUTOVER_EMAIL_RECIPIENT,journal:createEmailDeliveryJournal({token})});
  const readEvidence=createTerminalEvidenceReader({token});
  const notify=createTerminalNotifier({store,send,prepareEmail:createNotificationOutbox({token}),readEvidence:async ledger=>terminalEvidenceLines(ledger,await readEvidence())});
  const makeOps=async({ledger})=>createCutoverOperations({token,verificationContext:{journal,actorId:config.actorId,revision:ledger.revision},recordProduction:async({intent,result})=>{
   const evidence=await record({commit:intent.sha,year:intent.year,enabled:intent.enabled,revision:ledger.revision,attempt:1,at:new Date().toISOString(),result});
   console.log("Deployment evidence:",evidence.digest);
  }});
  report.result=await runCutoverBatch({store,makeOps,notify,runId:config.runId,armed:true,maxSteps:8,deadlineMs:25*60*1000});
  const {ledger}=await store.read();
  report.state=ledger.state;report.revision=ledger.revision;report.notification=ledger.notification;
  report.status="completed";
  if(report.result.status==="terminal"&&ledger.notification!=="sent"){report.status="notification-unconfirmed";process.exitCode=1;}
 }
}catch{
 // Do not echo arbitrary API/provider error messages or credentials.
 report.error="Execution failed or uncertain; inspect ledger and reconcile before retrying writes";
 process.exitCode=1;
}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
