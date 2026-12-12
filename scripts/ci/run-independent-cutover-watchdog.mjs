// Run on an external Node 24 host, not via GitHub Actions.
// No repository mutation or automatic host installation.
import process from "node:process";
import {independentWatchdog} from "./cutoverIndependentWatchdog.js";
try{
 const tick=independentWatchdog({env:process.env});
 const result=await tick();
 console.log(JSON.stringify(result));
}catch{
 console.error("Independent cutover watchdog tick failed; inspect external host and delivery service");
 process.exitCode=1;
}
