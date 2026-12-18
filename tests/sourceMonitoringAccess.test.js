/** @jest-environment node */
import {readFileSync} from "node:fs";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {deriveMonitoringApproval} from "../scripts/evidence/sourceMonitoringAccess.js";
import {reserveRequest} from "../scripts/evidence/sourceMonitoringRequestPolicy.js";
const config={...JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8")),enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId,url=sourceId.slice(7),now=Date.parse("2026-12-23T12:00:00Z"),day=86400000;
const robotsUrl=new URL(url).origin+"/robots.txt";
const terms={sourceId,url,kind:"source",allowed:true,reviewRef:"synthetic-terms",reviewedAt:now-day,expiresAt:now+2*day};
const response=text=>{const body=Buffer.from(text);return {sourceId,url:robotsUrl,kind:"http",status:200,contentType:"text/plain",retrievedAt:now-1000,body,rawDigest:createHash("sha256").update(body).digest("hex")};};
const robots=response("User-agent: *\nAllow: /");
const input={config,sourceId,url,kind:"source",terms,robots,now};
const derive=overrides=>deriveMonitoringApproval({...input,...overrides});
test("exact affirmative terms and fresh robots yield bounded approval usable by request policy",()=>{
 const result=derive({});
 expect(result.allowed).toBe(true);
 expect(result.approval.expiresAt).toBe(now-1000+day);
 expect(result.evidence.rawDigest).toBe(robots.rawDigest);
 expect(result.evidence.body).toBeUndefined();
 expect(reserveRequest({config,sourceId,url,kind:"source",approvals:[result.approval],addresses:["1.1.1.1"],ledger:[],runId:"fixture",runStartedAt:now,now}).allowed).toBe(true);
});
test("terms cannot be inferred from robots permission",()=>{
 for(const t of [null,{...terms,allowed:false},{...terms,url:robotsUrl},{...terms,expiresAt:now}])expect(derive({terms:t}).allowed).toBe(false);
});
test("robots retrieval requires separate exact terms approval",()=>{
 expect(derive({url:robotsUrl,kind:"robots"}).allowed).toBe(false);
 const result=derive({url:robotsUrl,kind:"robots",terms:{...terms,url:robotsUrl,kind:"robots"},robots:null});
 expect(result.approval).toMatchObject({kind:"robots",robotsAllowed:false,termsAllowed:true});
});
test("stale, future, unrelated, altered and denied robots cannot approve source",()=>{
 for(const record of [{...robots,retrievedAt:now-day},{...robots,retrievedAt:now+1},{...robots,sourceId:"other"},{...robots,url:"https://other.org/robots.txt"},{...robots,rawDigest:"wrong"},response("User-agent: *\nDisallow: /"),{...robots,status:404}])expect(derive({robots:record}).allowed).toBe(false);
});
test("no redirect or manual source approval",()=>{
 expect(derive({kind:"redirect"}).allowed).toBe(false);
 const manual=config.sources.find(s=>s.mode==="manual-only");
 expect(derive({sourceId:manual.sourceId,url:manual.sourceId.slice(7)}).allowed).toBe(false);
});
