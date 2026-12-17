/** @jest-environment node */
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {extractMonitoringSource} from "../scripts/evidence/sourceMonitoringExtractors.js";
import {classifyObservation,scopedFingerprint} from "../scripts/evidence/sourceMonitoringDetector.js";

const sourceId="source:https://boroughmarket.org.uk/events/bank-holiday-opening-times/";
// Synthetic HTML shaped around the observed headings and cross-year layout;
// these values are deliberately illustrative, not claims about Borough Market.
const html=(jan="CLOSED",noise="menu one",year=2026)=>[
 "<html><body><nav>"+noise+"</nav><main>",
 "<h1>Festive opening times "+year+"</h1>",
 "<p>Illustrative seasonal arrangements</p>",
 "<ul><li>Weekdays: 9am to 4pm</li><li>Saturday: 8am to 5pm</li></ul>",
 "<p>The following exceptions apply:</p>",
 "<p>24 December: 9am to 2pm<br>26 December: closed</p>",
 "<p>New Year’s Day "+(year+1)+": "+jan+"</p>",
 "<p>2 January "+(year+1)+": ordinary schedule resumes</p>",
 "<p>Times may change.</p>",
 "<h2>Explore the Market</h2><p>"+noise+"</p></main>",
 "<script>throw Error('not executed')</script><footer>2099</footer></body></html>"
].join("");
const response=markup=>{
 const body=Buffer.from(markup);
 return {kind:"http",status:200,contentType:"text/html; charset=utf-8",body,rawDigest:createHash("sha256").update(body).digest("hex")};
};
const parse=markup=>extractMonitoringSource(sourceId,response(markup));
test("extract programme scope including both explicit years and qualifications, not footer or nav",()=>{
 const out=parse(html());
 expect(out.quality).toBe("complete");
 expect(out.years).toEqual([2026,2027]);
 expect(out.facts.some(f=>f.value==="26 December: closed")).toBe(true);
 expect(out.facts.some(f=>f.value==="Times may change.")).toBe(true);
 expect(out.facts.every(f=>f.scope==="borough-festive-programme:2026")).toBe(true);
 expect(JSON.stringify(out)).not.toContain("menu one");
 expect(JSON.stringify(out)).not.toContain("2099");
});
test("navigation-only change does not alter fingerprint; dates and hours do",()=>{
 const baseline=scopedFingerprint(parse(html()));
 expect(scopedFingerprint(parse(html("CLOSED","new menu")))).toEqual(baseline);
 expect(scopedFingerprint(parse(html("10am to 2pm"))).digest).not.toBe(baseline.digest);
 expect(scopedFingerprint(parse(html().replace("24 December","23 December"))).digest).not.toBe(baseline.digest);
});
test("refuse incomplete or ambiguous layouts instead of replacing baseline",()=>{
 for(const markup of [
  html().replace("Explore the Market","Different heading"),
  html().replace("The following exceptions apply:","Revised schedule"),
  html().replace("<h1>Festive opening times 2026</h1>","<h1>Opening times</h1>"),
  html().replace("New Year’s Day 2027","New Year’s Day 2029"),
  html().replace("<h1>Festive opening times 2026</h1>","<h1>Festive opening times 2026</h1><h1>Festive opening times 2026</h1>")
 ]){
  const out=parse(markup);
  expect(out.quality).toBe("partial");
  expect(scopedFingerprint(out)).toBeNull();
 }
});
test("reject unrelated sources, non-HTML, bad digest and invalid UTF-8",()=>{
 const good=response(html());
 expect(extractMonitoringSource("source:https://example.com",good).reason).toBe("unsupported-source");
 expect(extractMonitoringSource(sourceId,{...good,contentType:"application/json"}).reason).toBe("unsupported-response");
 expect(extractMonitoringSource(sourceId,{...good,rawDigest:"a".repeat(64)}).reason).toBe("body-digest-mismatch");
 const body=Buffer.from([255]);
 expect(extractMonitoringSource(sourceId,{...good,body,rawDigest:createHash("sha256").update(body).digest("hex")}).reason).toBe("invalid-utf8");
});
test("integrates with detector, keeps past years eligible and missing target year unestablished",()=>{
 const first=response(html());
 const baseline=classifyObservation({sourceId,targetYear:2027,consultedAt:"2027-07-01T10:00:00Z",result:{...first,extraction:extractMonitoringSource(sourceId,first)}});
 expect(baseline.observation.content).toBe("baseline-established");
 const next=response(html("11am to 3pm"));
 const changed=classifyObservation({sourceId,targetYear:2027,consultedAt:"2027-07-02T10:00:00Z",previous:baseline.state,result:{...next,extraction:extractMonitoringSource(sourceId,next)}});
 expect(changed.review.kind).toBe("meaningful-change");
 expect(changed.observation.editorialStatus).toBe("not-reviewed");
 const stale=classifyObservation({sourceId,targetYear:2028,consultedAt:"2027-07-02T10:00:00Z",result:{...first,extraction:extractMonitoringSource(sourceId,first)}});
 expect(stale.review.kind).toBe("target-year-not-established");
});

const actonId="source:https://www.actonmarket.co.uk/market-closures-and-bad-weather";
// Illustrative fixture based on rendered headings and standing-policy scope;
// deliberately not a copied live page or a claim about actual opening times.
const actonHtml=(week="third week",noise="Menu",copyright=2026)=>[
 "<html><body><nav>"+noise+"</nav><main><h2>Bad Weather and Acton Market Closures</h2>",
 "<h5>We understand the disappointment.</h5><p>We keep the market open on normal trading days.</p>",
 "<ol><li>Weather</li></ol><p>Bad weather may close the market.</p><p>Decisions may be made in the morning.</p>",
 "<ol><li>Late December to Early January (Christmas &amp; New year)</li></ol>",
 "<p>The market closes before Christmas and reopens in the "+week+" of January.</p>",
 "</main><footer>Copyright © "+copyright+"</footer></body></html>"
].join("");
const acton=markup=>extractMonitoringSource(actonId,response(markup));
test("standing Acton policy has no edition year, preserves ordinary and exception wording",()=>{
 const out=acton(actonHtml());
 expect(out).toMatchObject({quality:"complete",scopeKind:"standing",years:[]});
 expect(out.facts.some(f=>f.scope==="acton-standing:winter"&&f.value.includes("third week"))).toBe(true);
 expect(out.facts.some(f=>f.scope==="acton-standing:weather"&&f.value.includes("morning"))).toBe(true);
 expect(scopedFingerprint(acton(actonHtml("third week","different menu",2027)))).toEqual(scopedFingerprint(out));
 expect(scopedFingerprint(acton(actonHtml("fourth week"))).digest).not.toBe(scopedFingerprint(out).digest);
});
test("standing extractor refuses missing sections, ambiguous heading and explicit annual dates",()=>{
 for(const markup of [
  actonHtml().replace("Weather</li>","Other</li>"),
  actonHtml().replace("reopens in the third week of January","reopens in 2027"),
  actonHtml().replace("third week of January","third week of January 2027"),
  actonHtml().replace("<h2>Bad Weather and Acton Market Closures</h2>","<h2>Other</h2>"),
  actonHtml().replace("Bad weather may close the market.","A general statement.")
 ])expect(acton(markup).quality).toBe("partial");
});
test("standing policy changes are detected without claiming a target-year programme",()=>{
 const first=response(actonHtml());
 const baseline=classifyObservation({sourceId:actonId,targetYear:2027,consultedAt:"2027-07-01T10:00:00Z",result:{...first,extraction:extractMonitoringSource(actonId,first)}});
 expect(baseline.observation).toMatchObject({content:"baseline-established",targetYearCoverage:"not-established",editorialStatus:"not-reviewed"});
 const next=response(actonHtml("fourth week"));
 const changed=classifyObservation({sourceId:actonId,targetYear:2027,consultedAt:"2027-07-02T10:00:00Z",previous:baseline.state,result:{...next,extraction:extractMonitoringSource(actonId,next)}});
 expect(changed.review).toMatchObject({kind:"meaningful-change",targetYearCoverage:"not-established",editorialStatus:"not-reviewed"});
 expect(changed.state.baseline.years).toEqual([]);
});
