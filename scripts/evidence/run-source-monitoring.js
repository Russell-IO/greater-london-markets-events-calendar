import process from "node:process";
import {runHostedMonitoring} from "./sourceMonitoringHostedEntry.js";

try{
 const result=await runHostedMonitoring();
 console.log(JSON.stringify(result));
 if(result.status==="held")process.exitCode=1;
}catch{
 // Raw exceptions may contain external data or credentials. Never log them.
 console.error("Hosted source monitoring failed; inspect durable state before retrying.");
 process.exitCode=1;
}
