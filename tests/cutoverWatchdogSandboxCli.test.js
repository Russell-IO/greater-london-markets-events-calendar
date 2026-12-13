/** @jest-environment node */
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,mkdirSync,readdirSync,rmSync,copyFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import process from "node:process";

const cli=resolve("scripts/ci/cutoverWatchdogSandboxCli.js");
const config=resolve("scripts/ci/watchdog-sandbox.wrangler.jsonc");
function runLocal({key="",withConfig=false,mockHttp=false}={}){
 const dir=mkdtempSync(join(tmpdir(),"watchdog-cli-test-"));
 try{
  const evidence=join(dir,"evidence");
  const checkout=join(dir,"checkout");
  mkdirSync(evidence);mkdirSync(checkout);
  const env={...process.env,TMPDIR:evidence,TEMP:evidence,TMP:evidence,CUTOVER_SANDBOX_READ_KEY:key};
  if(withConfig){
   mkdirSync(join(checkout,"scripts","ci"),{recursive:true});
   copyFileSync(config,join(checkout,"scripts","ci","watchdog-sandbox.wrangler.jsonc"));
   for(const args of [["init"],["add","."],["-c","user.name=Test","-c","user.email=test@example.invalid","-c","commit.gpgsign=false","commit","-m","fixture"]]){
    const git=spawnSync("git",args,{cwd:checkout,env,encoding:"utf8"});
    expect(git.status).toBe(0);
   }
  }
  const preload="globalThis.fetch=async()=>({ok:false,status:403,json:async()=>{throw Error('private-response-body')}})";
  const args=mockHttp?["--import","data:text/javascript,"+encodeURIComponent(preload),cli]:[cli];
  const result=spawnSync(process.execPath,args,{cwd:checkout,env,encoding:"utf8",timeout:15000});
  const files=readdirSync(evidence).filter(name=>name.startsWith("calendar-watchdog-sandbox-")&&name.endsWith(".json"));
  expect(files).toHaveLength(1);
  const raw=readFileSync(join(evidence,files[0]),"utf8");
  return {result,raw,report:JSON.parse(raw)};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
test("missing key emits a sanitized report before any deployment",()=>{
 const {result,report}=runLocal();
 expect(result.status).toBe(1);
 expect(report).toMatchObject({commit:null,failureStage:"local API key input",restoration:"not-attempted",results:[]});
});
test("invalid local config still emits a report without the supplied key",()=>{
 const key="fixture-key-not-a-real-secret";
 const {result,raw,report}=runLocal({key});
 expect(result.status).toBe(1);
 expect(report.failureStage).toBe("sandbox configuration validation");
 expect(raw+result.stdout+result.stderr).not.toContain(key);
});
test("HTTP failure reports status only without exposing key or provider payload",()=>{
 const key="fixture-key-not-a-real-secret";
 const {result,raw,report}=runLocal({key,withConfig:true,mockHttp:true});
 expect(result.status).toBe(1);
 expect(report).toMatchObject({failureStage:"Healthchecks preflight and initial check listing",apiHttpStatuses:[403],restoration:"not-attempted",results:[]});
 expect(report.commit).toMatch(/^[a-f0-9]{40}$/);
 expect(raw+result.stdout+result.stderr).not.toContain(key);
 expect(raw+result.stdout+result.stderr).not.toContain("private-response-body");
});
