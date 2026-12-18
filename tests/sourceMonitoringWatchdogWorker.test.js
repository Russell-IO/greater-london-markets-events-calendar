/** @jest-environment node */
import {readFileSync} from "node:fs";
import worker,{createMonitoringWatchdogWorker,SOURCE_MONITORING_WATCHDOG_CRON} from "../scripts/evidence/sourceMonitoringWatchdogWorker.js";
import {MONITORING_WATCHDOG_MAX_GITHUB_READS} from "../scripts/evidence/sourceMonitoringIndependentWatchdog.js";
const config=JSON.parse(readFileSync("scripts/evidence/source-monitoring-watchdog.wrangler.jsonc","utf8"));
test("isolated configuration is scheduled only, disarmed and within the external request ceiling",()=>{
 expect(config.name).toBe("calendar-source-monitoring-watchdog");
 expect(config.main).toBe("sourceMonitoringWatchdogWorker.js");
 expect(config.triggers.crons).toEqual([SOURCE_MONITORING_WATCHDOG_CRON]);
 expect(config.vars).toEqual({SOURCE_MONITORING_WATCHDOG_EXPECTED:"calendar-source-monitoring-pilot",SOURCE_MONITORING_WATCHDOG_ENABLED:"false"});
 expect(config.workers_dev).toBe(false);expect(config.preview_urls).toBe(false);
 for(const key of ["assets","routes","route","services","kv_namespaces","d1_databases","r2_buckets","durable_objects"])expect(config).not.toHaveProperty(key);
 expect(worker.fetch).toBeUndefined();
 expect(MONITORING_WATCHDOG_MAX_GITHUB_READS+2).toBeLessThanOrEqual(50);
});
test("disarmed scheduled entrypoint cannot make network requests",async()=>{
 const original=globalThis.fetch,log=jest.fn();
 globalThis.fetch=jest.fn(()=>{throw Error("Unexpected network");});
 try{
  const instance=createMonitoringWatchdogWorker({log});
  expect(await instance.scheduled({cron:SOURCE_MONITORING_WATCHDOG_CRON},config.vars)).toEqual({status:"disabled",reason:"not-armed"});
  expect(globalThis.fetch).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith("Source-monitoring watchdog:","disabled");
 }finally{globalThis.fetch=original;}
});
test("wrong cron is rejected before constructing the watchdog",async()=>{
 const makeWatchdog=jest.fn(),instance=createMonitoringWatchdogWorker({makeWatchdog});
 await expect(instance.scheduled({cron:"*/5 * * * *"},{})).rejects.toThrow("Unexpected source-monitoring watchdog schedule");
 expect(makeWatchdog).not.toHaveBeenCalled();
});
test("scheduled runtime reports only fixed status and propagates sanitized failure",async()=>{
 const log=jest.fn(),tick=jest.fn(async()=>({status:"alert",reason:"journal-evidence-unavailable"})),makeWatchdog=jest.fn(()=>tick),clock=()=>123;
 const instance=createMonitoringWatchdogWorker({makeWatchdog,clock,log});
 expect(await instance.scheduled({cron:SOURCE_MONITORING_WATCHDOG_CRON},config.vars)).toEqual({status:"alert",reason:"journal-evidence-unavailable"});
 expect(makeWatchdog).toHaveBeenCalledWith({env:config.vars,clock});
 expect(log).toHaveBeenCalledWith("Source-monitoring watchdog:","alert");
 tick.mockRejectedValueOnce(Error("sensitive external details"));
 await expect(instance.scheduled({cron:SOURCE_MONITORING_WATCHDOG_CRON},config.vars)).rejects.toThrow(/^Source-monitoring watchdog tick failed$/);
 expect(log).toHaveBeenCalledTimes(1);
});
