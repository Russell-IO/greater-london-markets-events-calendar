import {createMergeRehearsalOperations} from "../scripts/ci/cutoverMergeRehearsalOperations.js";
import {rehearsalIntent} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const intent=rehearsalIntent({runId:"123",attempt:1,mainSha:"a".repeat(40),baseSha:"b".repeat(40),actorId:368329762});
test("reject any noncanonical branch or path before network operations",()=>{
 const config={token:"test",intent,capture:async()=>{},fetchImpl:async()=>{throw Error("unexpected network");}};
 expect(()=>createMergeRehearsalOperations({...config,intent:{...intent,branch:"main"}})).toThrow("Invalid");
 expect(()=>createMergeRehearsalOperations({...config,intent:{...intent,path:"config/calendar.config.js"}})).toThrow("Noncanonical");
});
test("preflight drift and unrelated operations fail before any request",async()=>{
 const ops=createMergeRehearsalOperations({token:"test",intent,capture:async()=>({mainSha:"c".repeat(40),baseSha:intent.baseSha}),fetchImpl:async()=>{throw Error("unexpected network");}});
 await expect(ops.createInvalid(intent)).rejects.toThrow("baseline changed");
 await expect(ops.readPR(123)).rejects.toThrow("Unexpected");
 await expect(ops.merge(123,intent.baseSha)).rejects.toThrow("Unexpected");
 await expect(ops.correct(intent,intent.baseSha)).rejects.toThrow("Unexpected");
 await expect(ops.waitChecks(123,intent.baseSha,"success")).rejects.toThrow("Unexpected");
});
