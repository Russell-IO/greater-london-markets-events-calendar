import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {independentWatchdog} from "../scripts/ci/cutoverIndependentWatchdog.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
import {terminalEvidenceLines} from "../scripts/ci/cutoverTerminalEvidence.js";
import {createTerminalNotifier} from "../scripts/ci/cutoverNotification.js";
import {createNotificationOutbox} from "../scripts/ci/cutoverNotificationOutbox.js";
const start=Date.parse(CUTOVER.start),at=new Date(start).toISOString();
const env={CUTOVER_WATCHDOG_EXPECTED:"calendar-2027",CUTOVER_WATCHDOG_READ_TOKEN:"read-only-test",CUTOVER_WATCHDOG_EMAIL_ENDPOINT:"https://secondary.example.invalid/notify",CUTOVER_WATCHDOG_EMAIL_TOKEN:"secondary-test",CUTOVER_WATCHDOG_EMAIL_RECIPIENT:"owner@example.invalid"};
const blob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
test("independent watchdog handles GitHub outage, retries exact same alert and makes no repository writes",async()=>{
 let now=start+31*60000;
 const mails=[],gets=[];
 const fetchImpl=async(url,opts)=>{
  if(url.startsWith("https://api.github.com/")){gets.push({url,opts});throw Error("GitHub outage");}
  expect(url).toBe(env.CUTOVER_WATCHDOG_EMAIL_ENDPOINT);
  expect(opts.method).toBe("POST");expect(opts.headers.Authorization).toBe("Bearer secondary-test");
  const payload=JSON.parse(opts.body);mails.push(payload);
  return {ok:true,json:async()=>({accepted:true,key:payload.key})};
 };
 const tick=independentWatchdog({env,fetchImpl,clock:()=>now});
 expect(await tick()).toMatchObject({status:"alert",reason:"ledger-unavailable",notification:"accepted"});
 now+=60000;
 expect(await tick()).toMatchObject({notification:"accepted"});
 expect(mails[0]).toEqual(mails[1]);
 expect(gets).toHaveLength(4);
 expect(gets.every(g=>g.opts.method==="GET"&&g.opts.headers.Authorization==="Bearer read-only-test")).toBe(true);
 expect(gets[1].url).toContain("created="+encodeURIComponent(">="+new Date(start+31*60000-2*60*60*1000).toISOString()));
});
test("secondary delivery failure is not reported as accepted",async()=>{
 const fetchImpl=async url=>{if(url.startsWith("https://api.github.com/"))throw Error("outage");return {ok:false,status:503};};
 const tick=independentWatchdog({env,fetchImpl,clock:()=>start+31*60000});
 await expect(tick()).rejects.toThrow("Email gateway HTTP 503");
 expect(()=>independentWatchdog({env:{...env,CUTOVER_WATCHDOG_EXPECTED:""},fetchImpl})).toThrow("not configured");
});
test("verified terminal ledger needs no watchdog email even when workflow reader is unavailable",async()=>{
 let ledger=nextLedger(newLedger(),{type:"premerge-failed",at,runId:"1"},0);
 ledger=nextLedger(ledger,{type:"notification-sent",at,runId:"2"},1);
 const bytes=Buffer.from(JSON.stringify(ledger)),calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,opts});
  if(url.includes("/contents/"))return {ok:true,json:async()=>({type:"file",path:"cutover-state/2027.json",encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:blob(bytes)})};
  throw Error("workflow unavailable");
 };
 expect(await independentWatchdog({env,fetchImpl,clock:()=>start+31*60000})()).toEqual({status:"terminal",state:"premerge-failed"});
 expect(calls).toHaveLength(2);expect(calls.every(c=>c.opts.method==="GET")).toBe(true);
});
test("ambiguous failed baseline identities are not arbitrarily selected",()=>{
 const ledger=nextLedger(newLedger(),{type:"premerge-failed",at,runId:"1"},0);
 const record={commit:"a".repeat(40),revision:0,at,digest:"sha256:"+"b".repeat(64),hosts:{"github-pages":"unconfirmed","cloudflare-production":"unconfirmed"},privacy:"unconfirmed",artifacts:[]};
 expect(terminalEvidenceLines(ledger,[record,{...record,commit:"c".repeat(40)}])).toEqual(["Baseline diagnostic identity ambiguous; review ledger evidence manually"]);
});
test("actual notifier and outbox reuse frozen report across failed delivery and restart",async()=>{
 let ledger=nextLedger(newLedger(),{type:"premerge-failed",at,runId:"1"},0),file=null,writes=0,reads=0;
 const store={read:async()=>({ledger,blobSha:"a".repeat(40)}),advance:async({event,expectedRevision,transition})=>{ledger=transition(ledger,event,expectedRevision);return {ledger};}};
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/contents/")[1].split("?")[0];
  if(opts.method==="GET")return file?{ok:true,json:async()=>file}:{status:404};
  writes++;const body=JSON.parse(opts.body),bytes=Buffer.from(body.content,"base64");
  file={type:"file",path,encoding:"base64",content:body.content,size:bytes.length,sha:blob(bytes)};
  throw Error("lost response");
 };
 const messages=[];
 const make=()=>createTerminalNotifier({store,clock:()=>start,prepareEmail:createNotificationOutbox({token:"test",fetchImpl,delay:async()=>{}}),readEvidence:async()=>["detail "+(++reads)],send:async e=>{messages.push(e);return {accepted:messages.length>1,key:e.key};}});
 await make()({runId:"2"});await make()({runId:"3"});
 expect(ledger.notification).toBe("sent");
 expect(messages[0]).toEqual(messages[1]);expect(reads).toBe(1);expect(writes).toBe(1);
});
