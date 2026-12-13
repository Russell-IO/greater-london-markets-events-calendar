import {parseChecks,freshPair,assertSingleDown,runSandbox} from "../scripts/ci/cutoverWatchdogSandboxRunner.js";
const names=["Calendar Watchdog Sandbox Heartbeat","Calendar Watchdog Sandbox Health"];
const make=(name,i)=>({name,unique_key:"key"+i,status:"up",timeout:300,grace:300,last_ping:"2026-12-13T00:00:00Z"});
test("only named read-only checks with expected interval",()=>{
 const checks=names.map(make);
 expect(parseChecks({checks}).map(c=>c.key)).toEqual(["key0","key1"]);
 expect(()=>parseChecks({checks:[...checks,checks[0]]})).toThrow("exactly one");
 expect(()=>parseChecks({checks:[{...checks[0],uuid:"private"},checks[1]]})).toThrow("read-only");
 expect(()=>parseChecks({checks:[{...checks[0],grace:60},checks[1]]})).toThrow("five minutes");
});
test("stale, wrong-status and wrong-identity pings never pass",()=>{
 const before=[{key:"a",status:"up",ping:1},{key:"b",status:"up",ping:1}];
 const after=before.map(c=>({...c,ping:3}));
 expect(freshPair(after,before,2,"up")).toBe(true);
 expect(freshPair(after,before,4,"up")).toBe(false);
 expect(freshPair(after,before,2,"down")).toBe(false);
 expect(freshPair([{...after[0],key:"c"},after[1]],before,2,"up")).toBe(false);
});
test("duplicate suppression only verifies one down transition",()=>{
 const event={timestamp:new Date(1000).toISOString(),up:0};
 expect(assertSingleDown([event],0,2000)).toEqual({downTransitions:1,upTransitions:0});
 expect(()=>assertSingleDown([event,event],0,2000)).toThrow("one Down");
 expect(assertSingleDown({flips:[event]},0,2000)).toEqual({downTransitions:1,upTransitions:0});
 expect(()=>assertSingleDown({flips:[event,event]},0,2000)).toThrow("one Down");
 expect(()=>assertSingleDown({flips:[event,{...event,up:1}]},0,2000)).toThrow("one Down");
 expect(()=>assertSingleDown({flips:[null]},0,2000)).toThrow("Invalid transition listing");
 expect(()=>assertSingleDown({},0,2000)).toThrow("Invalid transition listing");
});
function simulation({fail=false}={}){
 let now=1000000,mode="observing",ping=now,downAt=0;
 const deployed=[],report={results:[]};
 const read=async()=>["a","b"].map((key,i)=>({key,ping,status:mode==="delivery-unavailable"?(now-ping>=600000?"down":"up"):i===1&&mode!=="observing"?"down":"up"}));
 const deploy=async scenario=>{deployed.push(scenario);if(fail&&scenario==="cancelled")throw Error("secret");mode=scenario;downAt=now+1;};
 const wait=async ms=>{now+=ms;if(mode!=="delivery-unavailable")ping=now;};
 return {deployed,report,run:()=>runSandbox({read,deploy,wait,clock:()=>now,flips:async()=>({flips:[{timestamp:new Date(downAt).toISOString(),up:0}]}),report})};
}
test("runs all scenarios, injected outage and restoration",async()=>{
 const f=simulation();await f.run();
 expect(f.report.failure).toBeUndefined();expect(f.report.restoration).toBe("passed");
 expect(f.deployed).toContain("delivery-unavailable");expect(f.deployed.at(-1)).toBe("observing");
 expect(f.report.results.filter(r=>r.scenario==="duplicate-failure")).toHaveLength(1);
});
test("stops on failure, restores healthy scenario, omits raw exception",async()=>{
 const f=simulation({fail:true});await f.run();
 expect(f.report.failure).toBeDefined();expect(f.report.failureStage).toBe("cancelled: deployment");expect(f.report.restoration).toBe("passed");
 expect(f.deployed.at(-1)).toBe("observing");expect(JSON.stringify(f.report)).not.toContain("secret");
});
