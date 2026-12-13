import worker,{createSandboxWatchdog} from "../scripts/ci/cutoverWatchdogSandboxWorker.js";
const heartbeat="https://hc-ping.com/12345678-abcd-4321-abcd-123456789abc",health="https://hc-ping.com/22345678-abcd-4321-abcd-123456789abc";
const env={CUTOVER_WATCHDOG_HEARTBEAT_URL:heartbeat,CUTOVER_WATCHDOG_HEALTH_URL:health};
test.each([
 ["observing",null],
 ["missed","scheduled-run-missed"],
 ["cancelled","workflow-cancelled"],
 ["failed","workflow-failed"],
 ["invalid","ledger-invalid"],
 ["stalled","ledger-stalled"],
 ["notification-unconfirmed","terminal-notification-unconfirmed"],
 ["github-unavailable","ledger-unavailable"]
])("synthetic runtime %s uses real policy and only fixed signal endpoints",async(scenario,reason)=>{
 const calls=[];
 const tick=createSandboxWatchdog({env:{...env,CUTOVER_WATCHDOG_SANDBOX_SCENARIO:scenario},fetchImpl:async(url,opts)=>{
  calls.push(url);expect(opts.method).toBe("POST");expect(opts.headers.Authorization).toBeUndefined();
  return {status:200};
 }});
 await expect(tick()).resolves.toEqual(reason?{status:"alert",reason}:{status:"observing"});
 expect(calls).toEqual([health+(reason?"/fail":""),heartbeat]);
});
test("signal outage withholds heartbeat and rejects tick",async()=>{
 const calls=[];
 const tick=createSandboxWatchdog({env:{...env,CUTOVER_WATCHDOG_SANDBOX_SCENARIO:"missed"},fetchImpl:async url=>{calls.push(url);return {status:503};}});
 await expect(tick()).rejects.toThrow("not acknowledged");
 expect(calls).toEqual([health+"/fail"]);
});
test("reject unknown scenario and cron before any external request; no public handler",async()=>{
 const fetchImpl=async()=>{throw Error("Unexpected network");};
 expect(()=>createSandboxWatchdog({env:{...env,CUTOVER_WATCHDOG_SANDBOX_SCENARIO:"production"},fetchImpl})).toThrow("Unknown synthetic");
 await expect(worker.scheduled({cron:"* * * * *"},env)).rejects.toThrow("Unexpected watchdog sandbox schedule");
 expect(worker.fetch).toBeUndefined();
});
test("scheduled entrypoint invokes policy and sends heartbeat only after health acknowledgement",async()=>{
 const previous=globalThis.fetch,log=jest.spyOn(console,"log").mockImplementation(()=>{}),calls=[];
 try{
  globalThis.fetch=async url=>{calls.push(url);return {status:200};};
  await worker.scheduled({cron:"*/5 * * * *"},{...env,CUTOVER_WATCHDOG_SANDBOX_SCENARIO:"observing"});
  expect(calls).toEqual([health,heartbeat]);expect(log).toHaveBeenCalledWith("Synthetic watchdog scenario:","observing","observing","no-alert");
 }finally{
  log.mockRestore();if(previous===undefined)delete globalThis.fetch;else globalThis.fetch=previous;
 }
});

test("injected delivery outage makes no real outbound calls",async()=>{
 const fetchImpl=jest.fn();
 const tick=createSandboxWatchdog({env:{...env,CUTOVER_WATCHDOG_SANDBOX_SCENARIO:"delivery-unavailable"},fetchImpl});
 await expect(tick()).rejects.toThrow("not acknowledged");expect(fetchImpl).not.toHaveBeenCalled();
});
