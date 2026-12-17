/** @jest-environment node */
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {classifyObservation,pilotDisposition,scopedFingerprint} from "../scripts/evidence/sourceMonitoringDetector.js";
const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const sourceId=config.sources[0].sourceId;
const rawDigest=createHash("sha256").update("fixture").digest("hex");
const extraction=(date="2027-01-01",years=[2027],version="fixture-v1")=>({quality:"complete",version,years,facts:[{scope:"edition",field:"date",value:date},{scope:"edition",field:"hours",value:"10:00–16:00"}]});
const ok=(value=extraction(),raw=rawDigest)=>({kind:"http",status:200,rawDigest:raw,extraction:value});
const run=(result,previous=null,consultedAt="2027-07-01T10:00:00Z",targetYear=2027)=>classifyObservation({sourceId,consultedAt,targetYear,result,previous});
const later="2027-07-02T10:00:00Z",later2="2027-07-03T10:00:00Z";

test("disabled pilot, due date and manual sources fail closed",()=>{
 expect(pilotDisposition(config,sourceId,"2026-12-23")).toBe("disabled");
 expect(pilotDisposition(config,sourceId,"2026-12-22")).toBe("deferred");
 expect(pilotDisposition(config,config.sources.find(s=>s.mode==="manual-only").sourceId,"2026-12-23")).toBe("manual-only");
 expect(pilotDisposition(config,"source:https://unknown.test/","2026-12-23")).toBe("not-in-pilot");
 expect(pilotDisposition({...config,enabled:true,approvedForNetwork:true},sourceId,"2026-12-23")).toBe("candidate-requires-access-check");
});

test("baseline, meaningful change and stable normalized scoped rows",()=>{
 const first=run(ok());
 expect(first.observation.content).toBe("baseline-established");
 expect(first.review).toBeNull();
 const noisy=extraction();
 noisy.facts.reverse();
 noisy.facts.push({...noisy.facts[0],value:"  "+noisy.facts[0].value+"  "});
 const second=run(ok(noisy,"a".repeat(64)),first.state,later);
 expect(second.observation.content).toBe("unchanged");
 const third=run(ok(extraction("2027-01-02")),second.state,later2);
 expect(third.observation.content).toBe("changed");
 expect(third.review.kind).toBe("meaningful-change");
 expect(third.observation.priorObservationId).toBe(second.observation.id);
 expect(third.observation.editorialStatus).toBe("not-reviewed");
 expect(third.state.baseline.digest).not.toBe(second.state.baseline.digest);
});

test("304 needs an existing validated matching conditional baseline",()=>{
 expect(run({kind:"http",status:304}).review.kind).toBe("unusable-not-modified");
 const first=run(ok());
 expect(run({kind:"http",status:304},first.state,later).observation.content).toBe("parser-uncertain");
 expect(run({kind:"http",status:304,conditionalBaselineDigest:rawDigest},first.state,later).observation.content).toBe("unchanged");
});

test.each([[301,"redirect"],[302,"redirect"],[403,"blocked"],[404,"not-found"],[410,"not-found"],[429,"throttled"],[503,"server-error"]])("HTTP %i maps to %s and cannot erase good baseline",(status,kind)=>{
 const first=run(ok());
 const next=run({kind:"http",status},first.state,later);
 expect(next.observation.retrieval).toBe(kind);
 expect(next.observation.content).toBe("not-assessed");
 expect(next.state.baseline).toEqual(first.state.baseline);
 expect(next.observation.editorialStatus).toBe("not-reviewed");
});

test("transient outage requires repeat and recovery remains a review lead",()=>{
 const first=run(ok());
 const timeout=run({kind:"timeout"},first.state,later);
 expect(timeout.review).toBeNull();
 const repeat=run({kind:"timeout"},timeout.state,later2);
 expect(repeat.review.kind).toBe("timeout");
 expect(repeat.state.consecutiveFailures).toBe(2);
 const third=run({kind:"timeout"},repeat.state,"2027-07-04T10:00:00Z");
 expect(third.review.dedupKey).toBe(repeat.review.dedupKey);
 const recovery=run(ok(),third.state,"2027-07-05T10:00:00Z");
 expect(recovery.review.kind).toBe("recovery");
 expect(recovery.state.consecutiveFailures).toBe(0);
});

test("access refusal and exhausted budget are deferrals, not source failures",()=>{
 const first=run(ok());
 for(const kind of ["access-refused","budget-deferred"]){
  const next=run({kind},first.state,later);
  expect(next.observation.retrieval).toBe(kind);
  expect(next.review).toBeNull();
  expect(next.state.consecutiveFailures).toBe(0);
 }
});

test("stale year, incomplete extraction and version changes are not verified changes",()=>{
 const first=run(ok());
 const stale=run(ok(extraction("2026-01-01",[2026])),first.state,later);
 expect(stale.observation.content).toBe("target-year-not-established");
 expect(stale.state.baseline).toEqual(first.state.baseline);
 expect(run(ok({...extraction(),quality:"partial"}),first.state,later).review.kind).toBe("parser-uncertain");
 expect(run(ok(extraction("2027-01-02",[2027],"fixture-v2")),first.state,later).review.kind).toBe("extractor-version-changed");
 expect(scopedFingerprint({...extraction(),facts:[]})).toBeNull();
});

test("past and future editions are equally represented, never inferred from elapsed time",()=>{
 const a=run(ok(extraction("2027-02-01")));
 const b=run(ok(extraction("2027-12-01")),a.state,later);
 expect(b.review.kind).toBe("meaningful-change");
 expect(b.observation.consultedOn).toBe("2027-07-02");
 expect(b.observation.editorialStatus).toBe("not-reviewed");
 expect(()=>run(ok(),a.state,later,2028)).toThrow("scope or chronology");
 expect(()=>run(ok(),a.state)).toThrow("scope or chronology");
 expect(()=>classifyObservation({sourceId:"source:http://example.test",consultedAt:later,targetYear:2027,result:ok()})).toThrow("Invalid source URL");
 expect(()=>run(ok(),null,"2027-02-30T10:00:00Z")).toThrow("Invalid consultation timestamp");
});

test("only explicit standing policy scopes allow an empty years list",()=>{
 const standing={quality:"complete",version:"fixture-standing",scopeKind:"standing",years:[],facts:[{scope:"acton-standing:winter",field:"policy",value:"Winter closure policy"}]};
 expect(scopedFingerprint(standing)).toMatchObject({scopeKind:"standing",years:[]});
 expect(scopedFingerprint({...standing,scopeKind:"dated"})).toBeNull();
 expect(scopedFingerprint({...standing,years:[2027]})).toBeNull();
 expect(scopedFingerprint({...standing,facts:[{scope:"edition",field:"date",value:"2027-01-01"}]})).toBeNull();
 const first=run(ok(standing));
 expect(first.observation.targetYearCoverage).toBe("not-established");
 const next=run({kind:"http",status:304,conditionalBaselineDigest:rawDigest},first.state,later);
 expect(next.observation).toMatchObject({content:"unchanged",targetYearCoverage:"not-established"});
});
