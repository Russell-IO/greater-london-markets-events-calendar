// Read-only real GitHub runtime rehearsal. Never invoke release writes.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {createCutoverOperations} from "./cutoverOperations.js";
import {planCutover,CUTOVER} from "./cutoverPlan.js";
const report={schemaVersion:1,scope:"Read-only runtime rehearsal; no ledger initialization, PR mutation, dispatch or deployment",status:"failed"};
try{
 const ops=createCutoverOperations({token:process.env.GH_TOKEN});
 const current=await ops.current();
 if(current.sha!==process.env.GITHUB_SHA)throw Error("Main advanced during rehearsal");
 const plan=planCutover({...current,baseSha:current.sha,now:new Date(CUTOVER.start)});
 if(plan.status!=="ready")throw Error("Current baseline is not ready for approved cutover");
 report.current={sha:current.sha,year:current.year,postcode:current.postcode,targetYear:current.data.year,targetEvents:current.data.individualEvents.length};
 report.operations=Object.keys(ops).sort();
 report.status="passed";
}catch(error){report.error=error instanceof Error?error.message:"Unknown rehearsal failure";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
