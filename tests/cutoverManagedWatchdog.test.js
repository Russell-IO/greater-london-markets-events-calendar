import {InvalidCutoverLedgerError} from "../scripts/ci/cutoverStore.js";
import {assessCutoverWatchdog} from "../scripts/ci/cutoverWatchdog.js";
import {createManagedWatchdogTick} from "../scripts/ci/cutoverManagedWatchdog.js";
const heartbeatUrl="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",healthUrl="https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc";
function fixture(decision,{outage=false,signalFailure=false}={}){
 const calls=[],readLedger=async()=>{if(outage)throw Error("private response");return {ledger:{}};};
 const options={heartbeatUrl,healthUrl,readLedger,readRuns:async()=>[],assess:({ledger})=>{if(outage)expect(ledger).toBeNull();return decision;},fetchImpl:async(url,opts)=>{calls.push({url,body:opts.body});return {status:signalFailure?503:200};}};
 return {calls,options,tick:()=>createManagedWatchdogTick(options)()};
}
test.each(["ledger-unavailable","ledger-invalid","scheduled-run-missed","workflow-cancelled","workflow-failed","ledger-stalled","terminal-notification-unconfirmed"])("send explicit failure separately from polling heartbeat for %s",async reason=>{
 const f=fixture({status:"alert",reason},{outage:reason==="ledger-unavailable"});await expect(f.tick()).resolves.toEqual({status:"alert",reason});
 expect(f.calls.map(c=>c.url)).toEqual([healthUrl+"/fail",heartbeatUrl]);
 expect(f.calls[0].body).toBe("Cutover watchdog: "+reason);
});
test.each(["succeeded","rolled-back","premerge-failed","rollback-failed","blocked"])("terminal health preserves outcome %s",async state=>{
 const f=fixture({status:"terminal",state});await f.tick();expect(f.calls.map(c=>c.url)).toEqual([healthUrl+(state==="succeeded"?"":"/fail"),heartbeatUrl]);
});
test("failed health signal suppresses heartbeat to trigger independent absence detection",async()=>{
 const f=fixture({status:"alert",reason:"ledger-stalled"},{signalFailure:true});await expect(f.tick()).rejects.toThrow("not acknowledged");expect(f.calls).toHaveLength(1);
});
test.each(["not-due","observing"])("ordinary tick %s does not claim completion",async status=>{
 const f=fixture({status});await f.tick();expect(f.calls[0].body).not.toMatch(/completed|succeeded/);expect(f.calls.map(c=>c.url)).toEqual([healthUrl,heartbeatUrl]);
});
test("reject untrusted URL, identical checks and unrecognized reason",async()=>{
 const f=fixture({status:"alert",reason:"secret value"});expect(()=>createManagedWatchdogTick({...f.options,heartbeatUrl:"https://example.com/"})).toThrow("configuration");expect(()=>createManagedWatchdogTick({...f.options,heartbeatUrl:healthUrl})).toThrow("separate");await expect(f.tick()).rejects.toThrow("Unknown");expect(f.calls).toHaveLength(0);
});

test("actual policy distinguishes invalid stored ledger from unavailable data",async()=>{
 const f=fixture({status:"alert",reason:"ledger-invalid"});
 const tick=createManagedWatchdogTick({...f.options,readLedger:async()=>{throw new InvalidCutoverLedgerError("Private invalid data");},assess:assessCutoverWatchdog,clock:()=>Date.parse("2027-01-01T00:31:00Z")});
 await expect(tick()).resolves.toEqual({status:"alert",reason:"ledger-invalid"});
 expect(f.calls[0].body).toBe("Cutover watchdog: ledger-invalid");
 expect(f.calls[0].url).toBe(healthUrl+"/fail");
});
