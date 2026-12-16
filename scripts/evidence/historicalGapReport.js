import process from "node:process";
import {readHistoricalGapInventory} from "./historicalGapInventory.js";
const report=readHistoricalGapInventory(process.cwd());
if(process.argv.length===2)console.log(JSON.stringify(report.summary,null,2));
else if(process.argv.length===3&&process.argv[2]==="--json")console.log(JSON.stringify(report,null,2));
else {console.error("Usage: node scripts/evidence/historicalGapReport.js [--json]");process.exitCode=1;}
