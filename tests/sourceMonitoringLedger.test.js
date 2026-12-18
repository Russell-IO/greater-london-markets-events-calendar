/** @jest-environment node */
import {mkdtemp,rm,readFile,writeFile,mkdir,unlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {readFileSync} from "node:fs";
import {createMonitoringLedger,initializeMonitoringLedger} from "../scripts/evidence/sourceMonitoringLedger.js";
import {reserveRequest} from "../scripts/evidence/sourceMonitoringRequestPolicy.js";
import {retrieveMonitoringSource} from "../scripts/evidence/sourceMonitoringTransport.js";
let parent,root;
const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId;
const url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const day=86400000;
const approval={sourceId,url,kind:"source",termsAllowed:true,robotsAllowed:true,reviewRef:"synthetic",reviewedAt:now-day,expiresAt:now+day};
const context={config,sourceId,url,kind:"source",approvals:[approval],addresses:["1.1.1.1"],runId:"run",runStartedAt:now-1000,now};
const row=(i,at=now,runId="run")=>({reservationId:runId+":"+i,runId,at,hostname:"boroughmarket.org.uk",sourceId,kind:"source"});
beforeEach(async()=>{parent=await mkdtemp(join(tmpdir(),"calendar-monitoring-"));root=join(parent,"ledger");await initializeMonitoringLedger(root);});
afterEach(async()=>{await rm(parent,{recursive:true,force:true});});

test("explicit initialization never resets an existing or missing ledger",async()=>{
 await expect(initializeMonitoringLedger(root)).rejects.toThrow();
 const backend=createMonitoringLedger(root);
 await backend.withExclusiveLease(async rows=>{expect(rows).toEqual([]);expect(await backend.persistReservation(row(0))).toBe(true);});
 await expect(initializeMonitoringLedger(root)).rejects.toThrow();
 await unlink(join(root,"ledger.json"));
 const callback=jest.fn();
 await expect(backend.withExclusiveLease(callback)).rejects.toThrow();
 expect(callback).not.toHaveBeenCalled();
});
test("independent instances preserve charged attempts and snapshot across restart",async()=>{
 const a=createMonitoringLedger(root);
 expect(await a.persistReservation(row(0))).toBe(false);
 await a.withExclusiveLease(async rows=>{
  expect(rows).toEqual([]);
  expect(await a.persistReservation(row(0))).toBe(true);
  expect(rows).toEqual([]);
 });
 const b=createMonitoringLedger(root);
 await b.withExclusiveLease(async rows=>{
  expect(rows).toEqual([row(0)]);
  expect(reserveRequest({...context,ledger:rows}).reason).toBe("host-spacing");
  expect(await b.persistReservation(row(1,now+10000))).toBe(true);
 });
 const c=createMonitoringLedger(root);
 await c.withExclusiveLease(async rows=>expect(rows).toEqual([row(0),row(1,now+10000)]));
});
test("lock contention and abandoned lock refuse without stealing",async()=>{
 const a=createMonitoringLedger(root),b=createMonitoringLedger(root);
 const blocked=jest.fn();
 await a.withExclusiveLease(async()=>{
  await expect(b.withExclusiveLease(blocked)).rejects.toThrow();
  await expect(a.withExclusiveLease(blocked)).rejects.toThrow();
 });
 expect(blocked).not.toHaveBeenCalled();
 await mkdir(join(root,"exclusive.lock"));
 await expect(b.withExclusiveLease(blocked)).rejects.toThrow();
 expect(blocked).not.toHaveBeenCalled();
});
test("callback error after reservation retains charge and releases normal lease",async()=>{
 const a=createMonitoringLedger(root);
 await expect(a.withExclusiveLease(async()=>{
  await a.persistReservation(row(0));throw Error("synthetic interruption");
 })).rejects.toThrow("synthetic interruption");
 await createMonitoringLedger(root).withExclusiveLease(async rows=>expect(rows).toEqual([row(0)]));
});
test("corrupt ledger never falls back to empty",async()=>{
 const p=join(root,"ledger.json");
 const state=JSON.parse(await readFile(p,"utf8"));
 await writeFile(p,JSON.stringify({...state,rows:[row(0)]}));
 const callback=jest.fn();
 await expect(createMonitoringLedger(root).withExclusiveLease(callback)).rejects.toThrow("checksum");
 expect(callback).not.toHaveBeenCalled();
});
test("ambiguous or invalid write retains lock for explicit recovery",async()=>{
 const a=createMonitoringLedger(root);
 await expect(a.withExclusiveLease(()=>a.persistReservation(row(3)))).rejects.toThrow("sequence");
 const callback=jest.fn();
 await expect(createMonitoringLedger(root).withExclusiveLease(callback)).rejects.toThrow();
 expect(callback).not.toHaveBeenCalled();
});
test("transport charges a failed request across independent instances",async()=>{
 const backend=createMonitoringLedger(root);
 const request=jest.fn(()=>{throw Error("synthetic request failure");});
 const result=await retrieveMonitoringSource({context,...backend,clock:()=>now,request});
 expect(result).toMatchObject({kind:"network-error"});
 expect(request).toHaveBeenCalledTimes(1);
 const restarted=createMonitoringLedger(root);
 const again=await retrieveMonitoringSource({context,...restarted,clock:()=>now,request});
 expect(again).toEqual({kind:"budget-deferred",reason:"host-spacing"});
 expect(request).toHaveBeenCalledTimes(1);
});

test("DNS preflight snapshots survive restart and cannot bypass an active lease",async()=>{
 const a=createMonitoringLedger(root);
 await a.withExclusiveLease(async()=>{
  expect(await a.persistReservation(row(0))).toBe(true);
  await expect(createMonitoringLedger(root).readLedger()).rejects.toThrow();
 });
 const restarted=createMonitoringLedger(root);
 const snapshot=await restarted.readLedger();
 expect(snapshot).toEqual([row(0)]);
 snapshot.length=0;
 expect(await restarted.readLedger()).toEqual([row(0)]);
 expect(await restarted.persistReservation(row(1,now+10000))).toBe(false);
});
