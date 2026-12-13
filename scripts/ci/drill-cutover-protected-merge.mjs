// Explicitly authorized synthetic rehearsal; never invokes the release writer.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {REHEARSAL_REPO,rehearsalIntent} from "./cutoverMergeRehearsalGuards.js";
import {createMergeRehearsalPreflight,RehearsalPreflightError} from "./cutoverMergeRehearsalPreflight.js";
import {createMergeRehearsalOperations} from "./cutoverMergeRehearsalOperations.js";
import {runProtectedMergeDrill} from "./cutoverProtectedMergeDrill.js";
const report={schemaVersion:1,scope:"Synthetic protected merge rehearsal; never production activation",status:"failed",checks:{}};
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
let stage="authorization";
try{
 const e=process.env;
 need(e.GITHUB_REPOSITORY===REHEARSAL_REPO&&e.GITHUB_REPOSITORY_ID==="1187438579"&&e.GITHUB_REF==="refs/heads/main"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.CUTOVER_ARMED!=="calendar-2027"&&e.CONFIRM_REHEARSAL==="rehearse-protected-merge"&&e.OWNER_CONFIRMED_ISOLATION==="true"&&e.GITHUB_RUN_ATTEMPT==="1","Rehearsal not authorized; do not rerun uncertain mutation");
 need(/^[1-9][0-9]*$/.test(e.CUTOVER_REHEARSAL_RULESET_ID??"")&&/^[1-9][0-9]*$/.test(e.CUTOVER_APP_ACTOR_ID??"")&&/^[a-f0-9]{40}$/.test(e.GITHUB_SHA??""),"Missing trusted rehearsal identity");
 stage="read-only-preflight";
 // Owner configured and an independent repository-owner API read verified
 // both zero-bypass rulesets on 12 December 2026. Pin their exact revisions.
 const ownerAttestation={
  main:{id:28251953,updatedAt:"2026-12-12T13:52:56.011+00:00"},
  rehearsal:{id:29387048,updatedAt:"2026-12-12T23:56:13.395+00:00"}
 };
 const preflight=createMergeRehearsalPreflight({token:e.GH_TOKEN,rulesetId:Number(e.CUTOVER_REHEARSAL_RULESET_ID),ownerAttestation});
 const capture=()=>preflight.capture(e.GITHUB_SHA);
 const baseline=await capture();
 stage="verify-original-seed";
 need(baseline.baseSha==="b6532d14325d401cb6612c764a3e469d937fe917","Original rehearsal seed changed");
 await preflight.verifySeed(baseline.baseSha,e.GITHUB_SHA);
 const intent=rehearsalIntent({runId:e.GITHUB_RUN_ID,attempt:1,mainSha:e.GITHUB_SHA,baseSha:baseline.baseSha,actorId:Number(e.CUTOVER_APP_ACTOR_ID)});
 report.branch=intent.branch;
 report.preflight=baseline;
 const ops=createMergeRehearsalOperations({token:e.GH_TOKEN,intent,capture});
 stage="synthetic-mutation";
 await runProtectedMergeDrill({intent,ops,report});
 report.status="passed";
}catch(error){
 report.stage=stage;
 if(error instanceof RehearsalPreflightError)report.diagnostic=error.message;
 report.error="Synthetic merge rehearsal failed or uncertain; review report and PR before any further write. Do not rerun.";
 process.exitCode=1;
}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
