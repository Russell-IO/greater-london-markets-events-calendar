import process from "node:process";
import {inspectMonitoringOperator} from "./sourceMonitoringOperatorInspection.js";
try{
 if(process.argv.length>3)throw Error("Unexpected arguments");
 const report=await inspectMonitoringOperator({mode:process.argv[2]??"status",env:process.env});
 console.log(JSON.stringify(report,null,2));
}catch{
 console.error("Monitoring operator inspection failed; verify the explicit target, read-only credential and applicable recovery conditions. No recovery performed.");
 process.exitCode=1;
}
