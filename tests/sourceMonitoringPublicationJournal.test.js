/** @jest-environment node */
import {newMonitoringPublicationJournal,replayMonitoringPublicationJournal,advanceMonitoringPublicationJournal} from "../scripts/evidence/sourceMonitoringPublicationJournal.js";
const prepared={type:"prepared",at:1,proposalDigest:"a".repeat(64),baseCommit:"b".repeat(40),headCommit:"c".repeat(40),observationIds:["monitoring:"+"d".repeat(64)]};
const submitted={type:"submitted",at:2,proposalDigest:prepared.proposalDigest,prNumber:123};
const published={type:"published",at:3,proposalDigest:prepared.proposalDigest,mergeCommit:"e".repeat(40)};
const advance=advanceMonitoringPublicationJournal,replay=replayMonitoringPublicationJournal;
test("persist pending publication across restarts and confirm only after submission",()=>{
 const initial=newMonitoringPublicationJournal(),first=advance(initial,prepared);
 expect(replay(first)[0].status).toBe("prepared");
 expect(()=>advance(first,published)).toThrow("confirmation");
 const second=advance(JSON.parse(JSON.stringify(first)),submitted);
 expect(replay(second)[0]).toMatchObject({status:"submitted",prNumber:123});
 expect(replay(advance(second,published))[0]).toMatchObject({status:"published",mergeCommit:published.mergeCommit});
 expect(replay(initial)).toEqual([]);
});
test("block overlapping proposals and repeated published observations",()=>{
 const first=advance(newMonitoringPublicationJournal(),prepared);
 const other={...prepared,at:4,proposalDigest:"f".repeat(64)};
 expect(()=>advance(first,other)).toThrow("conflicting");
 const done=advance(advance(first,submitted),published);
 expect(()=>advance(done,other)).toThrow("conflicting");
});
test("uncertain publication remains held until explicit reviewed reconciliation",()=>{
 const first=advance(newMonitoringPublicationJournal(),prepared);
 const held=advance(first,{type:"held",at:2,proposalDigest:prepared.proposalDigest,evidenceDigest:"f".repeat(64)});
 expect(replay(held)[0].status).toBe("held");
 expect(()=>advance(held,published)).toThrow();
 const reconciled=advance(held,{type:"reconciled",at:3,proposalDigest:prepared.proposalDigest,evidenceDigest:"e".repeat(64)});
 expect(replay(reconciled)[0].status).toBe("reconciled");
 expect(replay(advance(reconciled,{...prepared,at:4,proposalDigest:"f".repeat(64)})).at(-1).status).toBe("prepared");
});
test("reject corruption, invalid chronology and unexpected metadata",()=>{
 const first=advance(newMonitoringPublicationJournal(),prepared);
 expect(()=>replay({...first,checksum:"bad"})).toThrow("journal");
 expect(()=>advance(first,{...submitted,at:0})).toThrow("chronology");
 expect(()=>advance(first,{...submitted,extra:true})).toThrow("submission");
});
