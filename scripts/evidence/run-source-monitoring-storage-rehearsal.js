import process from "node:process";
import {rehearseMonitoringStorage} from "./sourceMonitoringStorageRehearsal.js";
try{
 const report=await rehearseMonitoringStorage({env:process.env});
 console.log(JSON.stringify(report));
}catch{
 console.error("Isolated storage rehearsal failed; inspect the unique drill branch before retrying. No production recovery authorized.");
 process.exitCode=1;
}
