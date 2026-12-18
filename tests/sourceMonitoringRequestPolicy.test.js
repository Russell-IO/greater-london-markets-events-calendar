/** @jest-environment node */
import {readFileSync} from "node:fs";
import {publicIPv4,reserveRequest} from "../scripts/evidence/sourceMonitoringRequestPolicy.js";
const disabled=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...disabled,enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId;
const url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const day=86400000;
const approval={sourceId,url,kind:"source",termsAllowed:true,robotsAllowed:true,reviewRef:"synthetic-review",reviewedAt:now-day,expiresAt:now+day};
const input={config,sourceId,url,kind:"source",approvals:[approval],addresses:["1.1.1.1"],ledger:[],runId:"run-a",runStartedAt:now-1000,now};
const reserve=overrides=>reserveRequest({...input,...overrides});
test("default configuration cannot authorize a request",()=>{
 expect(reserve({config:disabled})).toEqual({allowed:false,reason:"disabled"});
 const manual=config.sources.find(s=>s.mode==="manual-only");
 expect(reserve({sourceId:manual.sourceId,url:manual.sourceId.slice(7)}).reason).toBe("manual-only");
 expect(reserve({approvals:[]}).reason).toBe("access-not-approved");
 expect(reserve({approvals:[{...approval,robotsAllowed:false}]}).reason).toBe("access-not-approved");
 expect(reserve({approvals:[{...approval,expiresAt:now}]}).reason).toBe("access-not-approved");
 expect(reserve({approvals:[{...approval,reviewedAt:now+1}]}).reason).toBe("access-not-approved");
});
test("affirmative preflight returns a pinned, bounded non-redirecting GET reservation",()=>{
 const result=reserve({});
 expect(result.allowed).toBe(true);
 expect(result.request).toMatchObject({url,method:"GET",hostname:"boroughmarket.org.uk",pinnedAddress:"1.1.1.1",followRedirects:false,timeoutMs:20000,maxResponseBytes:2097152});
 expect(result.reservation).toMatchObject({runId:"run-a",hostname:"boroughmarket.org.uk",at:now});
 expect(input.ledger).toEqual([]);
});
test.each(["0.0.0.0","10.0.0.1","100.64.0.1","127.0.0.1","169.254.169.254","172.16.0.1","192.0.0.8","192.0.2.1","192.168.0.1","192.88.99.1","198.18.0.1","198.51.100.1","203.0.113.1","224.0.0.1","255.255.255.255","::1","::ffff:127.0.0.1","2606:4700:4700::1111","0177.0.0.1"])("reject nonpublic or unsupported address %s",address=>{
 expect(publicIPv4(address)).toBe(false);
 expect(reserve({addresses:["1.1.1.1",address]}).reason).toBe("unsafe-dns");
});
test("reject unsafe URLs and unapproved redirect hops",()=>{
 for(const target of ["http://example.com/","https://127.0.0.1/","https://example.com:444/","https://user@example.com/","https://foo.local/","https://example.com/#a"]){
  expect(reserve({url:target,kind:"redirect",redirectDepth:1}).reason).toBe("unsafe-url");
 }
 const target="https://www.boroughmarket.org.uk/events/bank-holiday-opening-times/";
 expect(reserve({url:target,kind:"redirect",redirectDepth:1}).reason).toBe("access-not-approved");
 const redirect={...approval,url:target,kind:"redirect"};
 expect(reserve({url:target,kind:"redirect",redirectDepth:1,approvals:[redirect]}).allowed).toBe(true);
 expect(reserve({url:target,kind:"redirect",redirectDepth:3,approvals:[redirect]}).reason).toBe("invalid-request-kind");
});
test("robots preflight requires its own exact review and counts as request",()=>{
 const robots="https://boroughmarket.org.uk/robots.txt";
 expect(reserve({url:robots,kind:"robots"}).reason).toBe("access-not-approved");
 const result=reserve({url:robots,kind:"robots",approvals:[{...approval,url:robots,kind:"robots",robotsAllowed:false}]});
 expect(result.allowed).toBe(true);
 expect(result.reservation.kind).toBe("robots");
 expect(reserve({ledger:[result.reservation]}).reason).toBe("host-spacing");
 expect(reserve({url:"https://example.com/robots.txt",kind:"robots"}).reason).toBe("invalid-robots-url");
});
const row=(i,hostname="boroughmarket.org.uk",at=now-20000-i*10000,runId="earlier")=>({reservationId:"id-"+i,runId,hostname,at});
test("shared rolling, host, run and spacing limits count prior reservations",()=>{
 expect(reserve({ledger:[row(1),row(2),row(3)]}).reason).toBe("request-budget");
 expect(reserve({ledger:Array.from({length:12},(_,i)=>row(i,"other-"+i+".example"))}).reason).toBe("request-budget");
 expect(reserve({ledger:Array.from({length:12},(_,i)=>row(i,"other-"+i+".example",now-day-1000,"run-a"))}).reason).toBe("request-budget");
 expect(reserve({ledger:[row(1,"boroughmarket.org.uk",now-9999)]}).reason).toBe("host-spacing");
 expect(reserve({ledger:[row(1,"boroughmarket.org.uk",now-10000)]}).allowed).toBe(true);
 expect(reserve({ledger:[row(1,"boroughmarket.org.uk",now-day),row(2,"boroughmarket.org.uk",now-day),row(3,"boroughmarket.org.uk",now-day)]}).allowed).toBe(true);
 expect(reserve({ledger:[row(1,"other.example",now+1)]}).reason).toBe("invalid-ledger");
});
test("deadline and over-permissive configuration fail closed",()=>{
 expect(reserve({runStartedAt:now-600000}).reason).toBe("run-deadline");
 expect(reserve({runStartedAt:now-599000}).request.timeoutMs).toBe(1000);
 expect(reserve({config:{...config,budget:{...config.budget,maxRequestsPerRolling24Hours:13}}}).reason).toBe("invalid-context");
});

test("reject all ASCII control characters, spaces, DEL and backslash before URL parsing",()=>{
 const controls=[...Array.from({length:33},(_,i)=>i),127,92];
 for(const point of controls){
  const target="https://example.com/a"+String.fromCharCode(point)+"b";
  const exactApproval={...approval,url:target,kind:"redirect"};
  expect(reserve({url:target,kind:"redirect",redirectDepth:1,approvals:[exactApproval]})).toEqual({allowed:false,reason:"unsafe-url"});
 }
});
