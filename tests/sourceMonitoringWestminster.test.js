/** @jest-environment node */
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {extractMonitoringSource} from "../scripts/evidence/sourceMonitoringExtractors.js";
import {classifyObservation,scopedFingerprint} from "../scripts/evidence/sourceMonitoringDetector.js";

const sourceId="source:https://www.westminster.gov.uk/licensing/markets-and-street-trading/street-trading-compliance";
// Synthetic markup informed by rendered headings, not actual policy text or URLs.
const html=({year=2017,updated="26 July 2023",doc="/media/illustrative-standard.pdf",casualDoc="/media/illustrative-casual.pdf",noise="menu"}={})=>[
 "<html><body><nav>"+noise+"</nav><main><h1>Street trading compliance</h1>",
 "<p>Illustrative conditions for traders.</p><h2>Page contents</h2><ul>",
 "<li><a href='#standard'>Street trading and temporary licence standard conditions</a></li>",
 "<li><a href='#casual'>Casual trader licence conditions</a></li></ul>",
 "<p>All licences have conditions.</p>",
 "<h2>Street trading and temporary licence standard conditions</h2>",
 "<p>Illustrative standard conditions apply since 4 January "+year+".</p>",
 "<p><a href='"+doc+"'>Street trading licence standard conditions</a> PDF</p>",
 "<p>Regular inspections check compliance.</p>",
 "<h2>Casual trader licence conditions</h2>",
 "<p><a href='"+casualDoc+"'>Conditions for casual licence holders</a> PDF</p>",
 "<p>Regular inspections of casual traders.</p>",
 "<p>Last updated: "+updated+"</p><p>"+noise+"</p></main><footer>2029</footer></body></html>"
].join("");
const response=markup=>{
 const body=Buffer.from(markup);
 return {kind:"http",status:200,body,contentType:"text/html; charset=utf-8",rawDigest:createHash("sha256").update(body).digest("hex")};
};
const extract=markup=>extractMonitoringSource(sourceId,response(markup));
const run=(markup,previous=null,consultedAt="2027-01-10T10:00:00Z")=>{
 const result=response(markup);
 return classifyObservation({sourceId,targetYear:2027,consultedAt,previous,result:{...result,extraction:extractMonitoringSource(sourceId,result)}});
};
test("retain policy wording, document links and page metadata without assigning annual coverage",()=>{
 const out=extract(html());
 expect(out).toMatchObject({quality:"complete",scopeKind:"standing",years:[]});
 expect(out.facts).toContainEqual({scope:"westminster-standing:standard",field:"policy",value:"Document URL: https://www.westminster.gov.uk/media/illustrative-standard.pdf"});
 expect(out.facts.some(f=>f.value.includes("4 January 2017"))).toBe(true);
 expect(out.facts).toContainEqual({scope:"westminster-standing:page-metadata",field:"policy",value:"Last updated: 26 July 2023"});
 expect(scopedFingerprint(extract(html({noise:"new nav"})))).toEqual(scopedFingerprint(out));
 expect(run(html()).observation.targetYearCoverage).toBe("not-established");
});
test("document replacement and policy dates generate review leads, not annual claim confirmation",()=>{
 const first=run(html());
 for(const changed of [html({doc:"/media/revised.pdf"}),html({year:2027}),html({updated:"4 January 2027"})]){
  const next=run(changed,first.state,"2027-01-11T10:00:00Z");
  expect(next.review).toMatchObject({kind:"meaningful-change",targetYearCoverage:"not-established",editorialStatus:"not-reviewed"});
  expect(next.state.baseline.years).toEqual([]);
 }
});
test("reject missing or ambiguous sections and unsafe linked document URLs",()=>{
 for(const markup of [
  html().replace("<h1>Street trading compliance</h1>","<h1>Other</h1>"),
  html().replace("<h2>Casual trader licence conditions</h2>","<h2>Other</h2>"),
  html().replace("Last updated:","Updated:"),
  html({doc:"https://example.com/unsafe.pdf"}),
  html({doc:"javascript:alert(1)"}),
  html().replace("Regular inspections check compliance.","General text."),
  html().replace("Conditions for casual licence holders</a>","Other</a>")
 ]){
  expect(extract(markup).quality).toBe("partial");
  expect(scopedFingerprint(extract(markup))).toBeNull();
 }
});
test("incomplete policy does not replace last known baseline",()=>{
 const first=run(html());
 const next=run(html().replace("Last updated:","Updated:"),first.state,"2027-01-11T10:00:00Z");
 expect(next.observation.content).toBe("parser-uncertain");
 expect(next.state.baseline).toEqual(first.state.baseline);
});
