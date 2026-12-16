import process from "node:process";
import {readFileSync} from "node:fs";
import {publishedClaimInventory,readPublishedChecks,auditPublishedClaims,holidayExclusionImpact} from "./publishedClaimAudit.js";
import {publishedMonitoringHandoff} from "./publishedMonitoringHandoff.js";
import {publishedPriorityQueue} from "./publishedPriorityQueue.js";
import {toCsv} from "./database.js";
const args=process.argv.slice(2),inventory=publishedClaimInventory(),batches=readPublishedChecks(process.cwd()),report=auditPublishedClaims(inventory,batches);
if(args.some(a=>!["--json","--outstanding-csv","--require-verified","--holiday-impact","--monitoring-handoff","--priority-queue"].includes(a))){console.error("Usage: node scripts/evidence/publishedClaimReport.js [--json | --outstanding-csv | --holiday-impact | --monitoring-handoff | --priority-queue] [--require-verified]");process.exitCode=1;}
else{
 if(args.includes("--priority-queue"))console.log(JSON.stringify(publishedPriorityQueue(inventory,report,batches,{deferrals:JSON.parse(readFileSync(new URL("../../docs/research/evidence/2027/priority-deferrals.json",import.meta.url),"utf8"))}),null,2));
 else if(args.includes("--monitoring-handoff"))console.log(JSON.stringify(publishedMonitoringHandoff(inventory,report,batches),null,2));
 else if(args.includes("--holiday-impact"))console.log(JSON.stringify(holidayExclusionImpact(),null,2));
 else if(args.includes("--outstanding-csv"))process.stdout.write(toCsv(report.outstanding));
 else console.log(JSON.stringify(args.includes("--json")?report:report.summary,null,2));
 if(args.includes("--require-verified")&&!report.summary.complete)process.exitCode=1;
}
