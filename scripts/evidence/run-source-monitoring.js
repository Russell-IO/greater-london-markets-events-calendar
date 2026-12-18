import process from "node:process";
import {appendFileSync} from "node:fs";
import {runHostedMonitoring} from "./sourceMonitoringHostedEntry.js";

try{
 const result=await runHostedMonitoring();
 if(!["finished","published","submitted","pending","held","disabled"].includes(result.status))throw Error("Unknown monitoring result");
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,"status="+result.status+"\n","utf8");
 console.log(JSON.stringify(result));
 if(result.status==="held")process.exitCode=1;
}catch{
 // Raw exceptions may contain external data or credentials. Never log them.
 console.error("Hosted source monitoring failed; inspect durable state before retrying.");
 process.exitCode=1;
}
