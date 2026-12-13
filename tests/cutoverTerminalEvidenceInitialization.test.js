import {initializationPlan,initializeCutoverState} from "../scripts/ci/cutoverStateInitialization.js";
import {terminalEvidenceLines,createTerminalEvidenceReader} from "../scripts/ci/cutoverTerminalEvidence.js";
import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
const mainSha="a".repeat(40),now=Date.parse(CUTOVER.start)-1000;
const intent={now,armed:false,confirmation:"initialize-calendar-2027",mainSha};
test("initialization requires explicit confirmation before approved window and unarmed release",()=>{
 expect(initializationPlan(intent).ledger).toEqual(newLedger());
 expect(()=>initializationPlan({...intent,armed:true})).toThrow("not authorized");
 expect(()=>initializationPlan({...intent,confirmation:"yes"})).toThrow("not authorized");
 expect(()=>initializationPlan({...intent,now:Date.parse(CUTOVER.start)})).toThrow("window closed");
});
test("existing state branch cannot be replaced",async()=>{
 const calls=[];
 const fetchImpl=async(url,opts)=>{calls.push(opts.method);return {ok:true,json:async()=>url.endsWith("/branches/main")?{commit:{sha:mainSha}}:{object:{sha:mainSha}}};};
 await expect(initializeCutoverState({...intent,token:"test",fetchImpl})).rejects.toThrow("already exists");
 expect(calls).toEqual(["GET","GET"]);
});
test("terminal evidence links exact recorded baseline, ignoring stale or wrong revision",()=>{
 const at="2027-01-01T00:00:00.000Z";
 const baseline=["production","privacy"].map((kind,i)=>({kind,runId:i+1,runAttempt:1,artifactId:i+3,workflowSha:mainSha,digest:"sha256:"+"f".repeat(64)}));
 let l=nextLedger(newLedger(),{type:"baseline-verified",sha:mainSha,evidence:baseline,at,runId:"1"},0);
 l=nextLedger(l,{type:"premerge-failed",at,runId:"2"},1);
 const record={commit:mainSha,revision:0,at,digest:"sha256:"+"b".repeat(64),hosts:{"github-pages":"verified","cloudflare-production":"unconfirmed"},privacy:"verified",artifacts:[baseline[0]]};
 const lines=terminalEvidenceLines(l,[{...record,revision:99},record]);
 expect(lines.join("\n")).toContain("Cloudflare unconfirmed");
 expect(lines.join("\n")).toContain("actions/runs/1 (attempt 1, artifact 3)");
 expect(terminalEvidenceLines(l,[])).toContain("Baseline detailed verification: not recorded");
});

test("terminal evidence reader enforces shared deadline instead of resetting timeout each request",async()=>{
 let t=0;
 const calls=[];
 const read=createTerminalEvidenceReader({token:"test",clock:()=>t,fetchImpl:async(url,opts)=>{
  calls.push({url,signal:opts.signal});
  t+=16000;
  const data=url.includes("/git/ref/")?{ref:"refs/heads/ops/calendar-2027-cutover-state",object:{sha:mainSha}}:[{type:"file",name:"b".repeat(64)+".json",path:"cutover-state/deployment-evidence/"+"b".repeat(64)+".json"}];
  return {ok:true,json:async()=>data};
 }});
 await expect(read()).rejects.toThrow("deadline exhausted");
 expect(calls).toHaveLength(2);
});
