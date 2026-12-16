/** @jest-environment node */
import {spawnSync} from "node:child_process";
const run=(...args)=>spawnSync(process.execPath,["scripts/evidence/report.js",...args],{encoding:"utf8",maxBuffer:32*1024*1024,timeout:90000});
test("existing CLI reconstructs 2026 and current published 2027 histories without merging edition scope",()=>{
 const historical=run("--event","duckPondChristmas");
 expect(historical.status).toBe(0);
 expect(JSON.parse(historical.stdout).historical2026.claims.some(c=>c.relation==="contradicts")).toBe(true);
 const live=run("--event","actonGeneralMarket");
 expect(live.status).toBe(0);
 const result=JSON.parse(live.stdout);
 expect(result.published2027.currentClaims.find(r=>r.field==="hours").verification.reviewHistory.some(h=>h.status==="disputed")).toBe(true);
 expect(result.published2027.currentClaims.find(r=>r.field==="bounds").status).toBe("not-established");
},120000);
test("published CSV and exact source query are accessible through the report CLI",()=>{
 const csv=run("--published-csv","outstanding");
 expect(csv.status).toBe(0);
 expect(csv.stdout).toContain('"claimKey"');
 expect(csv.stdout).toContain('"not-established"');
 const source=run("--source","https://chiswickflowermarket.com/calendar/");
 expect(source.status).toBe(0);
 expect(JSON.parse(source.stdout).historical2026.source.url).toBe("https://chiswickflowermarket.com/calendar/");
},120000);
