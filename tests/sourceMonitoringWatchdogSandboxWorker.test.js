/** @jest-environment node */
import {readFileSync} from "node:fs";
import worker,{createSyntheticMonitoringWatchdog} from "../scripts/evidence/sourceMonitoringWatchdogSandboxWorker.js";
const health="https://hc-ping.com/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",heartbeat="https://hc-ping.com/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const env={SOURCE_MONITORING_SANDBOX_ENABLED:"true",SOURCE_MONITORING_SANDBOX_HEALTH_URL:health,SOURCE_MONITORING_SANDBOX_HEARTBEAT_URL:heartbeat};
test.each([
 ["healthy","healthy","scheduled-operation-confirmed"],["loaded","healthy","scheduled-operation-confirmed"],
 ["missed","alert","scheduled-run-missed"],["cancelled","alert","workflow-cancelled"],
 ["invalid-journal","alert","journal-evidence-unavailable"],["stalled","alert","lease-stalled"]
])("synthetic %s exercises actual watchdog and only sandbox signals",async(scenario,status,reason)=>{
 const fetchImpl=jest.fn(async(url,options)=>{
  expect([health,health+"/fail",heartbeat]).toContain(url);
  expect(options.method).toBe("POST");expect(options.headers.Authorization).toBeUndefined();
  return new Response("OK",{status:200});
 });
 const tick=createSyntheticMonitoringWatchdog({env:{...env,SOURCE_MONITORING_SANDBOX_SCENARIO:scenario},fetchImpl});
 expect(await tick()).toEqual({status,reason});
 expect(fetchImpl.mock.calls.map(c=>c[0])).toEqual([health+(status==="alert"?"/fail":""),heartbeat]);
});
test("injected signal outage withholds heartbeat without external calls",async()=>{
 const fetchImpl=jest.fn();
 const tick=createSyntheticMonitoringWatchdog({env:{...env,SOURCE_MONITORING_SANDBOX_SCENARIO:"signal-unavailable"},fetchImpl});
 await expect(tick()).rejects.toThrow("signal unconfirmed");
 expect(fetchImpl).not.toHaveBeenCalled();
});
test("isolated configuration disabled and without public handler",async()=>{
 const config=JSON.parse(readFileSync("scripts/evidence/source-monitoring-watchdog-sandbox.wrangler.jsonc","utf8"));
 expect(config.name).toBe("calendar-source-monitoring-watchdog-sandbox");
 expect(config.vars.SOURCE_MONITORING_SANDBOX_ENABLED).toBe("false");
 expect(config.workers_dev).toBe(false);expect(config.preview_urls).toBe(false);
 expect(config.triggers.crons).toEqual(["*/15 * * * *"]);
 expect(worker.fetch).toBeUndefined();
 for(const key of ["routes","assets","services","kv_namespaces","d1_databases","r2_buckets"])expect(config).not.toHaveProperty(key);
 const fetchImpl=jest.fn();
 expect(await createSyntheticMonitoringWatchdog({env:config.vars,fetchImpl})()).toEqual({status:"disabled",reason:"not-armed"});
 expect(fetchImpl).not.toHaveBeenCalled();
 await expect(worker.scheduled({cron:"* * * * *"},config.vars)).rejects.toThrow("Unexpected synthetic monitoring schedule");
});
