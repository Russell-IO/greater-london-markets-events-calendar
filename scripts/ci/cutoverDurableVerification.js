// One deterministic reservation per verification kind/revision/attempt.
// A crash before dispatch is deliberately indistinguishable from a lost POST:
// never send a second request automatically for that reservation.
import {VerificationRunFailed} from "./cutoverVerificationDispatch.js";
import {verificationRequest} from "./cutoverVerificationJournal.js";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createDurableVerificationCollector({journal,dispatcher,reader,actorId,revision,attempt,clock=Date.now,maxAttempts=2}){
 need(Number.isSafeInteger(actorId)&&actorId>0,"Missing trusted verification actor");
 need(Number.isSafeInteger(maxAttempts)&&maxAttempts>=1&&maxAttempts<=2,"Invalid verification retry budget");
 async function collectAttempt(kind,workflowSha,preview,timeoutMs,number,last){
  const input={kind,workflowSha,revision,attempt:number,preview:preview??null};
  const request=verificationRequest(input);
  const {record,created}=await journal.reserve(input,new Date(Math.floor(clock()/1000)*1000).toISOString());
  const correlation={kind,workflowSha,requestId:request.requestId,notBefore:record.notBefore,actorId};
  let ticket;
  if(created){
   try{ticket=await dispatcher.dispatch({kind,workflowSha,...(preview?{preview}:{}),requestId:request.requestId});}
   catch{ticket=await dispatcher.recover(correlation);}
  }else ticket=await dispatcher.recover(correlation);
  need(ticket&&ticket.kind===kind&&ticket.workflowSha===workflowSha&&ticket.requestId===request.requestId&&Number.isSafeInteger(ticket.runId)&&ticket.runId>0,"Verification dispatch uncertain; reconcile or escalate");
  need(record.runId===null||record.runId===ticket.runId,"Recorded verification run differs");
  await journal.recordRun(request.requestId,ticket.runId);
  // Preserve original freshness boundary and refuse a substituted run.
  const exact={kind,workflowSha,requestId:request.requestId,notBefore:record.notBefore,runId:ticket.runId,actorId};
  try{await dispatcher.wait(exact,{timeoutMs});}
  catch(error){
   if(last&&kind==="production"&&error instanceof VerificationRunFailed&&typeof reader.readFailedProduction==="function"){
    return reader.readFailedProduction({...exact,now:new Date(clock())});
   }
   throw error;
  }
  return reader.read({...exact,now:new Date(clock())});
 }
 return async function collect(kind,workflowSha,preview,timeoutMs){
  // Only an authenticated, completed unsuccessful run allows another attempt.
  // Timeouts, lost acknowledgements and invalid artifacts never authorize one.
  for(let i=0;i<maxAttempts;i++){
   try{return await collectAttempt(kind,workflowSha,preview,timeoutMs,attempt+i,i===maxAttempts-1);}
   catch(error){if(!(error instanceof VerificationRunFailed)||i===maxAttempts-1)throw error;}
  }
 };
}
