/** @jest-environment node */
import {Buffer} from "node:buffer";
import {evaluateMonitoringRobots,monitoringProduct} from "../scripts/evidence/sourceMonitoringRobots.js";
const input={url:"https://example.org/events?year=2027",robotsUrl:"https://example.org/robots.txt",status:200,contentType:"text/plain"};
const check=(body,extra={})=>evaluateMonitoringRobots({...input,body:Buffer.from(body),...extra});
test("wildcard deny and longer allow",()=>{
 expect(check("User-agent: *\nDisallow: /events").allowed).toBe(false);
 expect(check("User-agent: *\nDisallow: /events\nAllow: /events?year=2027$").allowed).toBe(true);
});
test("specific groups override wildcard and combine",()=>{
 expect(check("User-agent: *\nDisallow: /\nUser-agent: "+monitoringProduct+"\nAllow: /events").allowed).toBe(true);
 expect(check("User-agent: "+monitoringProduct+"\nAllow: /\nUser-agent: "+monitoringProduct+"\nDisallow: /events").allowed).toBe(false);
});
test("wildcards, anchors, query and tie",()=>{
 expect(check("User-agent: *\nDisallow: /*year=2027$").allowed).toBe(false);
 expect(check("User-agent: *\nDisallow: /events$\n").allowed).toBe(true);
 expect(check("User-agent: *\nDisallow: /events\nAllow: /events").allowed).toBe(true);
});
test("percent encoding and case sensitivity",()=>{
 expect(check("User-agent: *\nDisallow: /%65vents").allowed).toBe(false);
 expect(check("User-agent: *\nDisallow: /Events").allowed).toBe(true);
});
test("fail closed on unavailable, wrong origin, unsupported or malformed",()=>{
 for(const status of [301,404,429,500])expect(check("",{status}).allowed).toBe(false);
 expect(check("",{robotsUrl:"https://other.org/robots.txt"}).allowed).toBe(false);
 expect(check("",{contentType:"text/html"}).allowed).toBe(false);
 expect(check("User-agent: *\nCrawl-delay: 60").allowed).toBe(false);
 expect(check("User-agent: *\nDisallow: /%xx").allowed).toBe(false);
 expect(check("User-agent: *\nDisallow:").allowed).toBe(true);
});
