import {executionConfig} from "../scripts/ci/cutoverExecutionConfig.js";
import {createCutoverEmailTransport} from "../scripts/ci/cutoverEmailTransport.js";
import {createWatchdogTick} from "../scripts/ci/cutoverWatchdogTick.js";
import {createDurableVerificationCollector} from "../scripts/ci/cutoverDurableVerification.js";
import {VerificationRunFailed} from "../scripts/ci/cutoverVerificationDispatch.js";
import {verificationRequest} from "../scripts/ci/cutoverVerificationJournal.js";
const env={GITHUB_REPOSITORY:"SachinKainth/greater-london-markets-events-calendar",GITHUB_REPOSITORY_ID:"1187438579",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",GITHUB_RUN_ID:"1"};
test("execution authorization is explicit, repository scoped and disabled by default",()=>{
 expect(executionConfig(env)).toEqual({armed:false,runId:"1"});
 expect(executionConfig({...env,CUTOVER_ARMED:"true"}).armed).toBe(false);
 expect(()=>executionConfig({...env,GITHUB_REF:"refs/heads/test"})).toThrow("Untrusted");
 expect(()=>executionConfig({...env,CUTOVER_ARMED:"calendar-2027"})).toThrow("token");
 expect(executionConfig({...env,CUTOVER_ARMED:"calendar-2027",GH_TOKEN:"test",CUTOVER_APP_ACTOR_ID:"42"})).toEqual({armed:true,runId:"1",actorId:42});
});
const email={key:"calendar-2027:1:premerge-failed",subject:"Cutover",text:"Review outcome"};
const options={endpoint:"https://example.invalid/mail",token:"test",recipient:"owner@example.invalid"};
test("email gateway gets stable idempotency key, no redirect, verifies exact acknowledgement",async()=>{
 const calls=[];
 const send=createCutoverEmailTransport({...options,fetchImpl:async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>({accepted:true,key:email.key})};}});
 expect(await send(email)).toEqual({accepted:true,key:email.key});
 expect(calls[0].opts.redirect).toBe("error");
 expect(calls[0].opts.headers["Idempotency-Key"]).toBe(email.key);
 expect(JSON.parse(calls[0].opts.body).to).toBe(options.recipient);
 await expect(createCutoverEmailTransport({...options,fetchImpl:async()=>({ok:true,json:async()=>({accepted:true,key:"wrong"})})})(email)).rejects.toThrow("not confirmed");
 expect(()=>createCutoverEmailTransport({...options,endpoint:"http://example.invalid"})).toThrow("Invalid");
});
test("watchdog reports unavailable evidence without writing or claiming delivery on failure",async()=>{
 const key="calendar-2027:watchdog:ledger-unavailable";
 const tick=createWatchdogTick({readLedger:async()=>{throw Error("unavailable");},readRuns:async()=>[],assess:args=>{expect(args.ledger).toBeNull();return {status:"alert",reason:"ledger-unavailable",key};},send:async e=>({accepted:true,key:e.key}),armed:true,clock:()=>0});
 expect(await tick()).toMatchObject({notification:"accepted",key});
});
test.each([true,false])("retry only authenticated completed run failure, not uncertain timeout: %s",async confirmed=>{
 const records=new Map(),remote=new Map(),dispatches=[];
 const journal={reserve:async(input,notBefore)=>{const request=verificationRequest(input),prior=records.get(request.requestId);if(prior)return {record:prior,created:false};const record={request,notBefore,runId:null};records.set(request.requestId,record);return {record,created:true};},recordRun:async(id,runId)=>{records.get(id).runId=runId;}};
 const dispatcher={dispatch:async t=>{const ticket={...t,runId:dispatches.length+1};dispatches.push(ticket);remote.set(t.requestId,ticket);return ticket;},recover:async t=>remote.get(t.requestId),wait:async t=>{expect(t.actorId).toBe(42);if(t.runId===1)throw confirmed?new VerificationRunFailed():Error("timeout");}};
 const reader={read:async t=>({runId:t.runId})};
 const collect=createDurableVerificationCollector({journal,dispatcher,reader,actorId:42,revision:2,attempt:1,clock:()=>0});
 if(confirmed){
  expect(await collect("production","a".repeat(40),null,1000)).toEqual({runId:2});
  expect(await collect("production","a".repeat(40),null,1000)).toEqual({runId:2});
  expect(dispatches).toHaveLength(2);
 }else{
  await expect(collect("production","a".repeat(40),null,1000)).rejects.toThrow("timeout");
  await expect(collect("production","a".repeat(40),null,1000)).rejects.toThrow("timeout");
  expect(dispatches).toHaveLength(1);
 }
});
