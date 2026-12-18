/** @jest-environment node */
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {newMonitoringReviewState,replayMonitoringReviewState,advanceMonitoringReviewState,initializeMonitoringReviewState,createMonitoringReviewStore} from "../scripts/evidence/sourceMonitoringReviewState.js";
const reviewId="monitoring-review:"+"a".repeat(64),digest="b".repeat(64);
const at="2026-12-23T12:00:00.000Z";
const event=(type,value=null)=>({at,reviewId,type,value});
const next=(state,type,value=null)=>advanceMonitoringReviewState(state,event(type,value));
let dir,path;
beforeEach(async()=>{dir=await mkdtemp(join(tmpdir(),"monitor-review-"));path=join(dir,"state.json");});
afterEach(async()=>rm(dir,{recursive:true,force:true}));
test("durable reservation and acknowledgement survive restart without another send",async()=>{
 await initializeMonitoringReviewState(path);
 const first=createMonitoringReviewStore(path);
 expect(await first.advance({expectedRevision:0,event:event("reserve",digest)})).toBe(true);
 expect(await first.advance({expectedRevision:0,event:event("attempt")})).toBe(false);
 expect(await first.advance({expectedRevision:1,event:event("attempt")})).toBe(true);
 const restarted=createMonitoringReviewStore(path);
 expect(replayMonitoringReviewState(await restarted.read())[0]).toMatchObject({reviewId,key:"source-monitoring:"+"a".repeat(64),delivery:"sending",attempts:1,review:"pending",payloadDigest:digest});
 await expect(restarted.advance({expectedRevision:2,event:event("attempt")})).rejects.toThrow("not eligible");
 expect(await restarted.advance({expectedRevision:2,event:event("accepted")})).toBe(true);
 expect(await restarted.advance({expectedRevision:3,event:event("acknowledge",digest)})).toBe(true);
 expect(replayMonitoringReviewState(await first.read())[0]).toMatchObject({delivery:"accepted",review:"acknowledged",attempts:1});
 await expect(first.advance({expectedRevision:4,event:event("attempt")})).rejects.toThrow("not eligible");
 await expect(initializeMonitoringReviewState(path)).rejects.toMatchObject({code:"EEXIST"});
});
test("ambiguous delivery requires reconciliation, known rejection permits another attempt",()=>{
 let state=next(newMonitoringReviewState(),"reserve",digest);
 state=next(state,"attempt");state=next(state,"uncertain");
 expect(()=>next(state,"attempt")).toThrow("not eligible");
 expect(()=>next(state,"reconcile-rejected")).toThrow("reconciliation");
 state=next(state,"reconcile-rejected",digest);
 state=next(state,"attempt");state=next(state,"rejected");
 state=next(state,"attempt");state=next(state,"accepted");
 expect(replayMonitoringReviewState(state)[0]).toMatchObject({attempts:3,delivery:"accepted",review:"pending"});
});
test("rejects unknown transitions, duplicate reservations, backwards time and tampered state",()=>{
 const state=next(newMonitoringReviewState(),"reserve",digest);
 expect(()=>next(state,"reserve",digest)).toThrow("duplicate");
 expect(()=>next(state,"accepted")).toThrow("outstanding");
 expect(()=>advanceMonitoringReviewState(state,{...event("attempt"),at:"2026-12-22T12:00:00.000Z"})).toThrow("chronology");
 expect(()=>replayMonitoringReviewState({...state,revision:5})).toThrow("Invalid review state");
 expect(()=>replayMonitoringReviewState({...state,events:[event("reserve","c".repeat(64))]})).toThrow("Invalid review state");
});
test("missing or corrupt store never initializes or overwrites itself",async()=>{
 const store=createMonitoringReviewStore(path);
 await expect(store.read()).rejects.toMatchObject({code:"ENOENT"});
 await writeFile(path,JSON.stringify({schemaVersion:1}));
 await expect(store.advance({expectedRevision:0,event:event("reserve",digest)})).rejects.toThrow("Invalid review state");
});
