/** @jest-environment node */
import {readFileSync} from "node:fs";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {initializeMonitoringReviewState,createMonitoringReviewStore,replayMonitoringReviewState} from "../scripts/evidence/sourceMonitoringReviewState.js";
import {deliverMonitoringReviews} from "../scripts/evidence/sourceMonitoringNotifications.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const sources=config.sources.filter(s=>s.mode==="scheduled-candidate");
const anchors=sources.map(({sourceId,anchorObservationId})=>({id:anchorObservationId,sourceId,url:sourceId.slice(7),publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"}));
const initial=()=>[{schemaVersion:1,year:2027,observations:anchors,checks:[]}];
const add=(batches,index=0,day=23,status=404,claim="first")=>{
 const anchor=anchors[index];
 return prepareMonitoringEvidence({config,batches,sourceId:anchor.sourceId,targetYear:2027,consultedAt:"2026-12-"+day+"T12:00:00Z",
  result:{kind:"http",status},report:{rows:[{claimKey:claim,productionId:"event-"+claim,verification:{observationIds:[anchor.id]}}]}}).batches;
};
const start=Date.parse("2026-12-26T12:00:00Z");
const receipt=(payload,status="accepted")=>({key:payload.key,payloadDigest:payload.payloadDigest,status});
let dir,path,store,now,send,batches;
beforeEach(async()=>{
 dir=await mkdtemp(join(tmpdir(),"monitor-notifications-"));path=join(dir,"state.json");
 await initializeMonitoringReviewState(path);store=createMonitoringReviewStore(path);
 now=start;batches=add(initial());send=jest.fn(async p=>receipt(p));
});
afterEach(async()=>rm(dir,{recursive:true,force:true}));
const run=(overrides={})=>deliverMonitoringReviews({enabled:true,batches,store,send,clock:()=>now,...overrides});
test("accepted notification survives restart and repeated canonical findings",async()=>{
 expect((await run()).outcomes[0].status).toBe("accepted");
 const payload=send.mock.calls[0][0];
 expect(payload.text).toContain("event-first");
 expect(payload.text).toContain("not an editorial decision");
 batches=add(batches,0,24,404,"second");
 expect((await run({store:createMonitoringReviewStore(path)})).outcomes[0].status).toBe("already-accepted");
 expect(send).toHaveBeenCalledTimes(1);
});
test("definite rejection retries the identical reserved payload with bounded attempts",async()=>{
 send.mockImplementation(async p=>receipt(p,"rejected"));
 expect((await run()).outcomes[0].status).toBe("rejected");
 batches=add(batches,0,24,404,"second");
 expect((await run()).outcomes[0].status).toBe("retry-deferred");
 now+=3600000;await run();
 now+=3600000;await run();
 now+=3600000;
 expect((await run()).outcomes[0].status).toBe("retry-limit");
 expect(send).toHaveBeenCalledTimes(3);
 expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
 expect(send.mock.calls[2][0]).toEqual(send.mock.calls[0][0]);
});
test.each(["throw","mismatch"])("ambiguous provider outcome (%s) requires reconciliation",async mode=>{
 send.mockImplementation(async p=>{if(mode==="throw")throw Error("secret-provider-error");return {...receipt(p),key:"wrong"};});
 expect((await run()).outcomes[0].status).toBe("uncertain");
 now+=3600000;
 expect((await run({store:createMonitoringReviewStore(path)})).outcomes[0].status).toBe("reconciliation-required");
 expect(send).toHaveBeenCalledTimes(1);
 expect(JSON.stringify(await store.read())).not.toContain("secret-provider-error");
});
test("lost outcome checkpoint leaves durable sending state and no automatic resend",async()=>{
 const unreliable={read:store.read,advance:args=>args.event.type==="accepted"?false:store.advance(args)};
 await expect(run({store:unreliable})).rejects.toThrow("checkpoint not confirmed");
 expect(replayMonitoringReviewState(await store.read())[0].delivery).toBe("sending");
 expect((await run()).outcomes[0].status).toBe("reconciliation-required");
 expect(send).toHaveBeenCalledTimes(1);
});
test("disabled mode and unconfirmed attempt never send",async()=>{
 expect(await run({enabled:false})).toEqual({status:"disabled",outcomes:[]});
 await expect(run({store:{read:store.read,advance:args=>args.event.type==="attempt"?false:store.advance(args)}})).rejects.toThrow("checkpoint not confirmed");
 expect(send).not.toHaveBeenCalled();
});
test("missing reserved evidence fails before sending another alert",async()=>{
 await run();
 batches=add(initial(),1);
 await expect(run()).rejects.toThrow("evidence mismatch");
 expect(send).toHaveBeenCalledTimes(1);
});
test("at most four delivery attempts per invocation",async()=>{
 batches=initial();
 for(let i=0;i<4;i++)batches=add(batches,i);
 batches=add(batches,0,24,403);
 const result=await run();
 expect(result.attempted).toBe(4);
 expect(result.outcomes.filter(o=>o.status==="run-limit")).toHaveLength(1);
 expect(send).toHaveBeenCalledTimes(4);
});
