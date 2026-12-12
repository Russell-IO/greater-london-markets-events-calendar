import {runCutoverBatch} from "../scripts/ci/cutoverRunner.js";
import {createTerminalNotifier} from "../scripts/ci/cutoverNotification.js";
import {assessCutoverWatchdog} from "../scripts/ci/cutoverWatchdog.js";
import {newLedger} from "../scripts/ci/cutoverLedger.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
const base="a".repeat(40),head="b".repeat(40),activeSha="c".repeat(40),rollbackHead="d".repeat(40),rollbackSha="e".repeat(40);
const old={enabled:false,snapshotSha256:null},active={enabled:true,snapshotSha256:CUTOVER.snapshot};
const lock={schemaVersion:1,status:"approved-published",scope:"GB",releaseId:CUTOVER.releaseId,provenanceSha256:CUTOVER.snapshot,tag:"postcode-gb-"+CUTOVER.snapshot,archiveSha256:"1".repeat(64),archiveBytes:1,independentVerificationRun:1,independentVerificationArtifact:2};
const proof=(commit,year,postcode)=>({hosts:Object.fromEntries(["github-pages","cloudflare-production"].map(h=>[h,{status:"passed",sha:commit,year,postcode}])),privacy:{status:"passed",sha:commit},evidence:["production","privacy"].map((kind,i)=>({kind,runId:i+1,runAttempt:1,artifactId:i+3,workflowSha:commit,digest:"sha256:"+"f".repeat(64)}))});
function scenario(failure="none"){
 let time=Date.parse(CUTOVER.start),ledger=newLedger(),current={sha:base,year:2026,postcode:old,lock,data:{year:2027,individualEvents:[{}]}},prs={},lose=failure==="lost-merge",sendCount=0;
 const calls=[],keys=[];
 const store={read:async()=>({ledger,blobSha:"f".repeat(40)}),advance:async({event,expectedRevision,transition})=>{ledger=transition(ledger,event,expectedRevision);return {ledger};}};
 const ops={current:async()=>current,verifyProduction:async({sha,year,enabled})=>{
  const v=proof(sha,year,enabled?active:old);
  if(sha===base&&failure==="premerge")v.privacy.status="failed";
  if(sha===activeSha&&["host","rollback","privacy","stale"].includes(failure)){
   if(failure==="privacy")v.privacy.status="failed";
   else if(failure==="stale")v.hosts["github-pages"].sha=base;
   else v.hosts["cloudflare-production"].status="failed";
  }
  if(sha===rollbackSha&&failure==="rollback")v.privacy.status="failed";
  return v;
 },open:async({mode})=>{calls.push("open:"+mode);return mode==="activate"?{prNumber:1,headSha:head}:{prNumber:2,headSha:rollbackHead};},
 inspect:async({mode,headSha})=>prs[mode]??{status:"open",headSha},
 verifyCandidate:async()=>({status:"ready",preview:{status:"passed"}}),
 merge:async({mode,prNumber,headSha,baseSha})=>{calls.push("merge:"+mode);const isActivation=mode==="activate",sha=isActivation?activeSha:rollbackSha;current={...current,sha,year:isActivation?2027:2026,postcode:isActivation?active:old};prs[mode]={status:"merged",headSha,sha,parentSha:baseSha};if(lose){lose=false;throw Error("injected lost merge response");}return {prNumber,sha};},
 closeUnmerged:async()=>true,expireActivation:async()=>true};
 const send=async e=>{keys.push(e.key);sendCount++;return {accepted:failure!=="notification"||sendCount>1,key:e.key};};
 const notify=createTerminalNotifier({store,send,clock:()=>time});
 const run=()=>runCutoverBatch({store,makeOps:async()=>ops,notify,runId:"123",armed:true,clock:()=>time});
 return {run,calls,keys,ledger:()=>ledger,advance:ms=>{time+=ms;},watch:()=>assessCutoverWatchdog({now:time,armed:true,ledger,runs:[]})};
}
test.each([["none","succeeded"],["premerge","premerge-failed"],["host","rolled-back"],["privacy","rolled-back"],["stale","rolled-back"],["rollback","rollback-failed"]])("orchestrated dry rehearsal %s reaches %s",async(failure,state)=>{
 const f=scenario(failure);
 await f.run();f.advance(31*60000);await f.run();f.advance(46*60000);await f.run();
 expect(f.ledger().state).toBe(state);
 expect(f.ledger().notification).toBe("sent");
 expect(f.keys).toHaveLength(1);
 expect(f.calls.filter(x=>x==="merge:activate")).toHaveLength(failure==="premerge"?0:1);
 expect(f.watch().status).toBe("terminal");
});
test("lost merge response reconciles exact recorded PR without duplicate write",async()=>{
 const f=scenario("lost-merge");
 await expect(f.run()).rejects.toThrow("lost merge response");
 await f.run();await f.run();
 expect(f.ledger().state).toBe("succeeded");
 expect(f.calls.filter(x=>x==="merge:activate")).toHaveLength(1);
});
test("notification retry uses stable key and watchdog detects unconfirmed delivery",async()=>{
 const f=scenario("notification");await f.run();
 expect(f.ledger().notification).toBe("failed");
 expect(f.watch().reason).toBe("terminal-notification-unconfirmed");
 await f.run();expect(f.ledger().notification).toBe("sent");
 expect(f.keys).toHaveLength(2);expect(f.keys[0]).toBe(f.keys[1]);
});
test("missed schedule detected without any execution or mutation",()=>{
 const f=scenario();f.advance(31*60000);
 expect(f.watch().reason).toBe("scheduled-run-missed");expect(f.calls).toHaveLength(0);
});
