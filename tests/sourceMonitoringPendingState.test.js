/** @jest-environment node */
import {newMonitoringPendingState,validateMonitoringPendingState,advanceMonitoringPendingState} from "../scripts/evidence/sourceMonitoringPendingState.js";
test("empty buffer is checksummed and cannot be cleared without publication",()=>{
 const state=newMonitoringPendingState();expect(validateMonitoringPendingState(state)).toEqual([]);
 expect(()=>advanceMonitoringPendingState(state,{type:"clear-published",mergeCommit:"a".repeat(40),observationIds:[]})).toThrow("publication mismatch");
 expect(()=>validateMonitoringPendingState({...state,revision:1})).toThrow("integrity");
});
test("invalid observation and mutable base are rejected",()=>{
 const state=newMonitoringPendingState();
 expect(()=>advanceMonitoringPendingState(state,{type:"append",baseCommit:"main",record:{}})).toThrow("base mismatch");
 expect(()=>advanceMonitoringPendingState(state,{type:"append",baseCommit:"a".repeat(40),record:{path:"config.js",observation:{}}})).toThrow("Invalid pending observation");
});
