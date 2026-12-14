import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
import {assessProductionCutoverWatchdog,WATCHDOG_COMPLETION_DEADLINE} from "../scripts/ci/cutoverWatchdog.js";
import {createManagedWatchdogTick} from "../scripts/ci/cutoverManagedWatchdog.js";
const start=Date.parse("2027-01-01T00:00:00Z");
const run=(status,conclusion=null)=>({id:1,created_at:new Date(start).toISOString(),status,conclusion});
const assess=(now,runs=[],ledger=newLedger())=>assessProductionCutoverWatchdog({now,armed:true,ledger,runs});
const baseline=()=>{
 const sha="a".repeat(40);
 const evidence=["production","privacy"].map((kind,i)=>({kind,runId:i+1,runAttempt:1,artifactId:i+3,workflowSha:sha,digest:"sha256:"+"b".repeat(64)}));
 return nextLedger(newLedger(),{type:"baseline-verified",sha,evidence,at:new Date(start).toISOString(),runId:"1"},0);
};
test("pre-start and start grace have exact boundaries",()=>{
 expect(assess(start-1)).toEqual({status:"not-due"});
 expect(assess(start+30*60000-1).status).toBe("observing");
 expect(assess(start+30*60000).reason).toBe("scheduled-run-missed");
});
test.each([["queued",null],["waiting",null],["completed","success"]])("unproven start %s cannot suppress independent deadline", (status,conclusion)=>{
 expect(assess(start+30*60000,[run(status,conclusion)]).reason).toBe("cutover-start-unconfirmed");
});
test("preserve explicit workflow failure and provisional active-run handling",()=>{
 expect(assess(start+31*60000,[run("completed","cancelled")]).reason).toBe("workflow-cancelled");
 expect(assess(start+31*60000,[run("completed","failure")]).reason).toBe("workflow-failed");
 expect(assess(start+31*60000,[run("in_progress")]).status).toBe("observing");
 expect(assess(start+45*60000,[run("in_progress")]).reason).toBe("no-ledger-progress");
});
test("durable progress outlives the recent workflow lookback",()=>{
 expect(assess(start+3*3600000,[],baseline()).reason).toBe("ledger-stalled");
});
test("activation and completion deadlines independently escalate unresolved state",()=>{
 const activationEnd=Date.parse("2027-01-02T00:00:00Z");
 const completion=Date.parse(WATCHDOG_COMPLETION_DEADLINE);
 expect(assess(activationEnd,[],baseline()).reason).toBe("activation-window-expired");
 expect(assess(completion-1,[],baseline()).reason).toBe("activation-window-expired");
 expect(assess(completion,null,baseline())).toMatchObject({status:"alert",reason:"cutover-completion-overdue",key:"calendar-2027:watchdog:completion:1"});
});
test("terminal outcome with unconfirmed notification never becomes healthy",()=>{
 const failed=nextLedger(newLedger(),{type:"premerge-failed",at:new Date(start).toISOString(),runId:"1"},0);
 const completion=Date.parse(WATCHDOG_COMPLETION_DEADLINE);
 expect(assess(completion,[],failed).reason).toBe("terminal-notification-unconfirmed");
 const sent=nextLedger(failed,{type:"notification-sent",at:new Date(start).toISOString(),runId:"1"},1);
 expect(assess(completion,[],sent)).toEqual({status:"terminal",state:"premerge-failed"});
});
test.each(["cutover-start-unconfirmed","cutover-completion-overdue"])("managed signal adapter accepts %s",async reason=>{
 const calls=[];
 const tick=createManagedWatchdogTick({readLedger:async()=>({ledger:newLedger()}),readRuns:async()=>[],assess:()=>({status:"alert",reason}),heartbeatUrl:"https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",healthUrl:"https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc",fetchImpl:async(url,opts)=>{calls.push({url,body:opts.body});return {status:200};}});
 await expect(tick()).resolves.toEqual({status:"alert",reason});
 expect(calls[0].body).toBe("Cutover watchdog: "+reason);
 expect(calls[0].url.endsWith("/fail")).toBe(true);
 expect(calls).toHaveLength(2);
});
