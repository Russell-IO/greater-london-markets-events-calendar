import {createWatchdogIncident,createWatchdogIncidentSender} from "../scripts/ci/cutoverWatchdogIncident.js";
import {createManagedWatchdogTick} from "../scripts/ci/cutoverManagedWatchdog.js";
const incident=(reason,revision,key)=>createWatchdogIncident({status:"alert",reason,key},{revision});
test("same reason and revision is stable; changed reason or revision is distinct",()=>{
 const a=incident("ledger-stalled",1);
 expect(incident("ledger-stalled",1)).toEqual(a);
 expect(new Set([a.key,incident("ledger-stalled",2).key,incident("cutover-completion-overdue",1).key]).size).toBe(3);
});
test("workflow identity distinguishes runs and reasons",()=>{
 const key="calendar-2027:watchdog:run:";
 const a=incident("workflow-failed",1,key+"42");
 expect(new Set([a.key,incident("workflow-failed",1,key+"43").key,incident("workflow-cancelled",1,key+"42").key]).size).toBe(3);
 expect(()=>incident("workflow-failed",1,"private data")).toThrow("Missing workflow");
});
test("untrusted ledger does not leak a revision or arbitrary reason",()=>{
 expect(createWatchdogIncident({status:"alert",reason:"ledger-invalid"},{revision:"private"})).toMatchObject({revision:null});
 expect(()=>incident("private",1)).toThrow("Unknown");
 expect(()=>incident("ledger-stalled",undefined)).toThrow("revision");
});
test("successful and observing decisions need no incident; terminal failures do",()=>{
 expect(createWatchdogIncident({status:"observing"},{})).toBeNull();
 expect(createWatchdogIncident({status:"terminal",state:"succeeded"},{})).toBeNull();
 expect(createWatchdogIncident({status:"terminal",state:"rolled-back"},{revision:5})).toMatchObject({reason:"terminal-rolled-back",revision:5});
});
test("idempotent gateway contract receives stable key and exact payload",async()=>{
 const accepted=new Map(),attempts=[];
 const sender=createWatchdogIncidentSender(async message=>{
  attempts.push(message);
  if(!accepted.has(message.key))accepted.set(message.key,message);
  return {accepted:true,key:message.key};
 });
 const a=incident("ledger-stalled",1);
 await sender(a);await sender(a);await sender(incident("ledger-stalled",2));
 expect(attempts[0]).toEqual(attempts[1]);
 expect(accepted.size).toBe(2);
 await expect(createWatchdogIncidentSender(async()=>({accepted:true,key:"wrong"}))(a)).rejects.toThrow("not confirmed");
});
test("incident acceptance required before heartbeat, even when health signal succeeded",async()=>{
 const calls=[];
 const a=incident("ledger-stalled",1);
 const tick=createManagedWatchdogTick({readLedger:async()=>({ledger:{}}),readRuns:async()=>[],assess:()=>({status:"alert",reason:a.reason,incident:a}),heartbeatUrl:"https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",healthUrl:"https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc",fetchImpl:async url=>{calls.push(url);return {status:200};},sendIncident:async x=>{calls.push(x.key);return {accepted:false,key:x.key};}});
 await expect(tick()).rejects.toThrow("not confirmed");
 expect(calls).toEqual(["https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc/fail",a.key]);
});
