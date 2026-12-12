// Bounded trusted runner. Does not initialize state, schedule, or arm itself.
import {runCutoverStep} from "./cutoverController.js";
import {isTerminal} from "./cutoverLedger.js";
import {validatePersistedLedger} from "./cutoverLedgerIntegrity.js";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export async function runCutoverBatch({store,makeOps,notify,runId,armed=false,clock=Date.now,maxSteps=8,deadlineMs=25*60*1000,step=runCutoverStep}){
 need(armed===true,"Cutover is not armed");
 need(typeof runId==="string"&&/^[1-9][0-9]*$/.test(runId),"Invalid runner identity");
 need(Number.isSafeInteger(maxSteps)&&maxSteps>0&&maxSteps<=12&&Number.isSafeInteger(deadlineMs)&&deadlineMs>0&&deadlineMs<=50*60*1000,"Invalid runner budget");
 const end=clock()+deadlineMs;
 let transitions=0;
 while(transitions<maxSteps&&clock()<end){
  const {ledger}=await store.read();
  validatePersistedLedger(ledger);
  if(isTerminal(ledger)){
   if(ledger.notification!=="sent")await notify({runId});
   return {status:"terminal",state:ledger.state,transitions};
  }
  // Each invocation is scoped to the exact persisted revision, including
  // durable verification requests. Waiting returns control to the scheduler.
  const ops=await makeOps({ledger,runId});
  const result=await step({store,ops,runId,armed,clock});
  if(result.status==="waiting")return {...result,transitions};
  if(result.status==="terminal")continue;
  need(result.status==="advanced"&&result.revision===ledger.revision+1,"Unexpected controller progress");
  transitions++;
 }
 return {status:"budget-exhausted",transitions};
}
