import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
import {runCutoverBatch} from "../scripts/ci/cutoverRunner.js";
import {terminalEmail,createTerminalNotifier} from "../scripts/ci/cutoverNotification.js";
import {assessCutoverWatchdog} from "../scripts/ci/cutoverWatchdog.js";
const at="2027-01-01T00:00:00.000Z",now=Date.parse(at),clock=()=>now;
const terminal=()=>nextLedger(newLedger(),{type:"premerge-failed",at,runId:"7"},0);
function memory(initial=newLedger()){
 let ledger=initial;
 return {read:async()=>({ledger,blobSha:"a".repeat(40)}),advance:async({event,expectedRevision,transition})=>{
  ledger=transition(ledger,event,expectedRevision);return {ledger};
 }};
}
test("runner advances scoped revisions and invokes terminal notification",async()=>{
 const store=memory(),seen=[];
 const makeOps=async({ledger})=>{seen.push(ledger.revision);return {};};
 const step=async()=>{const {ledger}=await store.read();const next=await store.advance({event:{type:"premerge-failed",at,runId:"7"},expectedRevision:ledger.revision,transition:nextLedger});return {status:"advanced",revision:next.ledger.revision};};
 let notified=0;
 expect(await runCutoverBatch({store,makeOps,step,notify:async()=>{notified++;},runId:"7",armed:true,clock})).toEqual({status:"terminal",state:"premerge-failed",transitions:1});
 expect(seen).toEqual([0]);expect(notified).toBe(1);
});
test("runner refuses unarmed execution, yields on wait and bounds transitions",async()=>{
 const store=memory(),args={store,makeOps:async()=>({}),notify:async()=>{},runId:"7",clock};
 await expect(runCutoverBatch(args)).rejects.toThrow("not armed");
 expect(await runCutoverBatch({...args,armed:true,step:async()=>({status:"waiting",state:"planned",reason:"pending"})})).toMatchObject({status:"waiting",transitions:0});
 expect(await runCutoverBatch({...args,armed:true,maxSteps:1,step:async()=>({status:"advanced",revision:1})})).toEqual({status:"budget-exhausted",transitions:1});
});
test("terminal report uses stable key, no invented host success",()=>{
 const l=terminal(),email=terminalEmail(l);
 expect(email.key).toBe("calendar-2027:1:premerge-failed");
 expect(email.text).toContain("GitHub Pages: not confirmed");
 expect(email.text).toContain("actions/runs/7");
 expect(()=>terminalEmail(newLedger())).toThrow("No terminal");
});
test("notification failure retries same key and records acceptance only once",async()=>{
 const store=memory(terminal()),keys=[];
 const notify=createTerminalNotifier({store,clock,send:async email=>{keys.push(email.key);return {accepted:keys.length>1,key:email.key};}});
 expect(await notify({runId:"8"})).toEqual({status:"failed",notification:"failed"});
 expect(await notify({runId:"9"})).toEqual({status:"accepted",notification:"sent"});
 expect(await notify({runId:"10"})).toEqual({status:"already-sent"});
 expect(keys).toEqual(["calendar-2027:1:premerge-failed","calendar-2027:1:premerge-failed"]);
});
test("watchdog flags missed schedules, failed/cancelled runs, expired activation and unconfirmed email",()=>{
 const args={now:now+31*60000,armed:true,ledger:newLedger(),runs:[]};
 expect(assessCutoverWatchdog({...args,now:now-1})).toEqual({status:"not-due"});
 expect(assessCutoverWatchdog(args).reason).toBe("scheduled-run-missed");
 expect(assessCutoverWatchdog({...args,armed:false}).reason).toBe("not-armed");
 expect(assessCutoverWatchdog({...args,ledger:null}).reason).toBe("ledger-unavailable");
 expect(assessCutoverWatchdog({...args,ledger:{}}).reason).toBe("ledger-invalid");
 const run={id:7,created_at:at,status:"completed",conclusion:"cancelled"};
 expect(assessCutoverWatchdog({...args,runs:[run]}).reason).toBe("workflow-cancelled");
 expect(assessCutoverWatchdog({...args,now:now+86400000,runs:[{...run,conclusion:"success"}]}).reason).toBe("activation-window-expired");
 expect(assessCutoverWatchdog({...args,ledger:terminal()}).reason).toBe("terminal-notification-unconfirmed");
 const sent=nextLedger(terminal(),{type:"notification-sent",at,runId:"8"},1);
 expect(assessCutoverWatchdog({...args,ledger:sent})).toEqual({status:"terminal",state:"premerge-failed"});
});

test.each(["read-error","invalid-lines","oversize"])("terminal email still sends if optional evidence fails: %s",async mode=>{
 const store=memory(terminal()),emails=[];
 let reserved;
 const notify=createTerminalNotifier({store,clock,readEvidence:async()=>{
  if(mode==="read-error")throw Error("private diagnostic detail");
  return mode==="invalid-lines"?[123]:["x".repeat(20001)];
 },prepareEmail:async(key,build)=>{reserved??=await build();expect(reserved.key).toBe(key);return reserved;},send:async email=>{emails.push({...email});return {accepted:emails.length===2,key:email.key};}});
 await expect(notify({runId:"8"})).resolves.toMatchObject({status:"failed"});
 await expect(notify({runId:"9"})).resolves.toMatchObject({status:"accepted"});
 expect(emails[0]).toEqual(emails[1]);
 expect(emails[0].text).toContain("Detailed verification evidence unavailable");
 expect(emails[0].text).toContain("GitHub Pages: not confirmed");
 expect(emails[0].text).not.toContain("private diagnostic detail");
});
