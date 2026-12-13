// Local operator-only integration runner. API requests are GET only.
// Never pass the project API key to Wrangler or include provider payloads in evidence.
import {spawnSync} from "node:child_process";
import {readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import process from "node:process";
import {parseChecks,runSandbox} from "./cutoverWatchdogSandboxRunner.js";
const worker="calendar-2027-cutover-watchdog-sandbox";
const config="scripts/ci/watchdog-sandbox.wrangler.jsonc";
const failures=["missed","cancelled","failed","invalid","stalled","notification-unconfirmed","github-unavailable"];
const scenarios=["observing",...failures,"delivery-unavailable"];
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const iso=t=>new Date(t).toISOString();
// Fixed stage labels only: never log arbitrary exception messages or child output.
let stage="local API key input";
function execute(command,args,env){
 const r=spawnSync(command,args,{env,encoding:"utf8",timeout:180000,windowsHide:true});
 need(!r.error&&r.status===0,"Local command failed; check Wrangler authentication or deployment separately");
 return r.stdout;
}
export async function main(){
 const report={schemaVersion:1,commit:null,startedAt:iso(Date.now()),results:[],restoration:"not-attempted",emailReceipt:"not-verified",cpuTime:"not-measured"};
 const path=join(tmpdir(),"calendar-watchdog-sandbox-"+Date.now()+".json");
 try{
 const key=process.env.CUTOVER_SANDBOX_READ_KEY;
 delete process.env.CUTOVER_SANDBOX_READ_KEY;
 need(typeof key==="string"&&key.length>0,"Missing local read-only project API key");
 stage="sandbox configuration validation";
 const cfg=JSON.parse(readFileSync(config,"utf8"));
 need(cfg.name===worker&&cfg.main==="cutoverWatchdogSandboxWorker.js"&&cfg.workers_dev===false&&cfg.preview_urls===false&&JSON.stringify(cfg.triggers?.crons)==='["*/5 * * * *"]'&&Object.keys(cfg).every(k=>["name","main","compatibility_date","compatibility_flags","workers_dev","preview_urls","observability","triggers","vars"].includes(k)),"Unsafe sandbox configuration");
 stage="Git commit validation";
 const sha=execute("git",["rev-parse","HEAD"],process.env).trim();
 need(/^[a-f0-9]{40}$/.test(sha),"Invalid Git commit");
 report.commit=sha;
 stage="Git working tree cleanliness (run git status --porcelain)";
 need(!execute("git",["status","--porcelain"],process.env).trim(),"Use a clean reviewed checkout");
 const api=async path=>{
  const r=await fetch("https://healthchecks.io/api/v3/"+path,{method:"GET",redirect:"error",headers:{"X-Api-Key":key},signal:AbortSignal.timeout(15000)});
  if(!r.ok){
   // Preserve all HTTP errors, including any during restoration, without URLs or bodies.
   (report.apiHttpStatuses??=[]).push(r.status);
   throw Error("Healthchecks read-only API unavailable");
  }
  return r.json();
 };
 const deploy=async scenario=>{
  need(scenarios.includes(scenario),"Unknown sandbox scenario");
  console.log("Deploying synthetic scenario:",scenario);
  const args=["wrangler@4.173.1","deploy","--config",config,"--var","CUTOVER_WATCHDOG_SANDBOX_SCENARIO:"+scenario];
  // All command tokens above are fixed or allowlisted, never secrets.
  const env={...process.env,CI:"true"};
  const output=process.platform==="win32"?execute("cmd.exe",["/d","/s","/c","npx.cmd "+args.join(" ")],env):execute("npx",args,env);
  need(output.includes(worker),"Sandbox Worker identity not confirmed");
 };
 stage="Healthchecks preflight and initial check listing";
 await runSandbox({read:async()=>parseChecks(await api("checks/")),flips:key=>api("checks/"+encodeURIComponent(key)+"/flips/?seconds=3600"),deploy,report,log:console.log});
 }catch{
  report.failure="Sandbox runner failed";
  report.failureStage=stage;
 }finally{
 delete process.env.CUTOVER_SANDBOX_READ_KEY;
 stage="sandbox evidence report output";
 report.finishedAt=iso(Date.now());
 writeFileSync(path,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 console.log(JSON.stringify(report,null,2));
 console.log("Evidence report:",path);
 if(report.failure||report.restoration!=="passed")process.exitCode=1;
 }
}
main().catch(()=>{console.error("Sandbox runner failed at: "+stage+"; no private details logged.");process.exitCode=1;});
