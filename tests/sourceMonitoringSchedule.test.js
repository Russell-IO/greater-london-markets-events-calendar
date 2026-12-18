/** @jest-environment node */
import {readFileSync} from "node:fs";
import {planMonitoringRun} from "../scripts/evidence/sourceMonitoringSchedule.js";
const original=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...original,enabled:true,approvedForNetwork:true};
const now=Date.parse("2026-12-23T12:00:00Z"),day=86400000;
const candidates=config.sources.filter(s=>s.mode==="scheduled-candidate");
const ids=candidates.map(s=>s.sourceId);
const reviews=candidates.map(({sourceId})=>{
 const url=sourceId.slice(7);
 const terms={sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic terms",reviewedAt:now-1000,expiresAt:now+day};
 return {sourceId,layoutValidated:true,layoutReviewRef:"synthetic layout",terms,robotsTerms:{...terms,url:new URL(url).origin+"/robots.txt",kind:"robots"}};
});
const plan=overrides=>planMonitoringRun({config,ledger:[],sourceReviews:reviews,runId:"new",runStartedAt:now,now,...overrides});
const reason=(result,id)=>result.decisions.find(d=>d.sourceId===id).reason;
const row=(sourceId,at,runId="prior",i=0,kind="source")=>({sourceId,at,hostname:new URL(sourceId.slice(7)).hostname,kind,runId,reservationId:runId+":"+i});
test("disabled configuration, not-before and manual-only sources cannot be selected",()=>{
 expect(plan({config:original}).selected).toEqual([]);
 expect(plan({now:now-day,runStartedAt:now-day}).selected).toEqual([]);
 const result=plan();
 expect(result.selected).toHaveLength(4);
 expect(result.estimatedRequests).toBe(8);
 expect(result.decisions.filter(d=>d.reason==="manual-only")).toHaveLength(5);
 expect(plan({config:{...config,sources:[...config.sources].reverse()}})).toEqual(result);
});
test("cadence uses most recent charged reservation including robots-only attempts",()=>{
 const ledger=[row(ids[0],now-day,"prior",0,"robots"),row(ids[3],now-day,"prior",1)];
 const result=plan({ledger});
 expect(reason(result,ids[0])).toBe("not-due");
 expect(reason(result,ids[3])).toBe("not-due");
 expect(result.decisions.find(d=>d.sourceId===ids[3]).dueAt).toBe(now+13*day);
 expect(result.selected).toHaveLength(2);
 expect(reason(plan({ledger:[row(ids[0],now-7*day)]}),ids[0])).toBe("selected");
});
test("requires independent layout and both exact current terms reviews",()=>{
 expect(plan({sourceReviews:[]}).selected).toEqual([]);
 const result=plan({sourceReviews:reviews.map((r,i)=>i===0?{...r,layoutValidated:false}:i===1?{...r,robotsTerms:{...r.robotsTerms,url:r.terms.url}}:i===2?{...r,terms:{...r.terms,expiresAt:now}}:r)});
 expect(reason(result,ids[0])).toBe("layout-review-unavailable");
 expect(reason(result,ids[1])).toBe("terms-not-approved");
 expect(reason(result,ids[2])).toBe("terms-not-approved");
 expect(result.selected).toEqual([ids[3]]);
});
test("allocates two budget slots per source without changing reservations",()=>{
 const extra="source:https://example.org/events";
 const ledger=Array.from({length:9},(_,i)=>row(extra,now-60000,"prior",i));
 const before=JSON.stringify(ledger);
 const result=plan({ledger});
 expect(result.selected).toHaveLength(1);
 expect(result.estimatedRequests).toBe(2);
 expect(result.decisions.filter(d=>d.reason==="request-budget")).toHaveLength(3);
 expect(JSON.stringify(ledger)).toBe(before);
 const limited=plan({config:{...config,budget:{...config.budget,maxRequestsPerRun:3}}});
 expect(limited.selected).toHaveLength(1);
});
test("host limit and spacing also account for unrelated source reservations",()=>{
 const host=new URL(ids[0].slice(7)).origin;
 const other="source:"+host+"/other";
 expect(reason(plan({ledger:[row(other,now-1000)]}),ids[0])).toBe("host-spacing");
 expect(reason(plan({ledger:[row(other,now-60000,"prior",0),row(other,now-40000,"prior",1)]}),ids[0])).toBe("request-budget");
});
test("expired run and insufficient approval window do not start new sequences",()=>{
 expect(plan({runStartedAt:now-600000}).selected).toEqual([]);
 const result=plan({sourceReviews:reviews.map(r=>({...r,terms:{...r.terms,expiresAt:now+1000}}))});
 expect(result.selected).toEqual([]);
 expect(result.decisions.filter(d=>d.reason==="insufficient-window")).toHaveLength(4);
});
test("rejects malformed schedules, duplicate sources, future and corrupt ledger entries",()=>{
 expect(()=>plan({config:{...config,sources:[...config.sources,config.sources[0]]}})).toThrow("schedule");
 expect(()=>plan({config:{...config,budget:{...config.budget,maxRequestsPerRun:99}}})).toThrow("context");
 expect(()=>plan({ledger:[row(ids[0],now+1)]})).toThrow("Future");
 expect(()=>plan({ledger:[row(ids[0],now-1,"prior",2)]})).toThrow("sequence");
});
