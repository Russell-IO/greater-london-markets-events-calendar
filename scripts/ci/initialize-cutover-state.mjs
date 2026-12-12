// Explicit manual initialization entry point. No invocation from execution.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {initializeCutoverState} from "./cutoverStateInitialization.js";
const report={schemaVersion:1,scope:"Owner-confirmed create-only state initialization",status:"failed"};
try{
 const env=process.env;
 if(env.GITHUB_REPOSITORY!=="SachinKainth/greater-london-markets-events-calendar"||env.GITHUB_REPOSITORY_ID!=="1187438579"||env.GITHUB_REF!=="refs/heads/main"||env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.CUTOVER_ARMED==="calendar-2027")throw Error("Untrusted initialization context");
 const result=await initializeCutoverState({token:env.GH_TOKEN,now:Date.now(),armed:false,confirmation:env.INITIALIZATION_CONFIRMATION,mainSha:env.GITHUB_SHA});
 Object.assign(report,{status:"passed",...result});
}catch{report.error="Initialization refused or uncertain; inspect existing branch, never reset or blindly retry";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
