import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
import {normalizeProduction,diagnoseProduction,normalizePrivacy,normalizePreview} from "../scripts/ci/cutoverHostedEvidence.js";
const commit="a".repeat(40),other="b".repeat(40),url="https://abc123-greater-london-markets-events-calendar.sachinkainth.workers.dev/";
const privatePaths=["README.md","scripts/metadata/stage_public_site.py","docs/architecture/postcode-published-lock.json"];
const counts={initialCount:6420,boroughCount:1275,quarterCount:0,freeCount:0};
const input=enabled=>({commit,year:enabled?2027:2026,enabled});
const gate=enabled=>({enabled,snapshotSha256:enabled?CUTOVER.snapshot:null});
const prod=(enabled=true)=>({schemaVersion:2,expectedProduction:{sha:commit,year:input(enabled).year,postcode:gate(enabled)},hosts:[
 ["github-pages","https://sachinkainth.github.io/greater-london-markets-events-calendar/"],
 ["cloudflare-production","https://greater-london-markets-events-calendar.sachinkainth.workers.dev/"]
].map(([name,url])=>({name,url,requireStaged:true,expectedSha:commit,build:{sha:commit},year:input(enabled).year,staged:true,errors:[],
 excluded:privatePaths.map(path=>({path,status:404})),snapshotStatus:enabled?200:404,
 browsers:["desktop","mobile"].map(viewport=>({viewport,publicGate:enabled?"enabled":"disabled",postcodeRequests:enabled?2:0,...(enabled?{counts:{...counts}}:{})}))}))});
const preview=(enabled=true)=>({schemaVersion:1,target:{url,sha:commit,mode:enabled?"enabled":"disabled"},expectedSnapshot:CUTOVER.snapshot,cases:["desktop","mobile"].map(viewport=>({viewport,status:"passed",observedBuildSha:commit,year:input(enabled).year,httpStatus:200,finalOrigin:new URL(url).origin,publicPathStatus:Object.fromEntries(privatePaths.map(p=>[p,404])),...(enabled?{staticRequests:2,counts:{...counts}}:{})}))});
const privacy=()=>({schemaVersion:1,status:"success",expectedProductionSha:commit,observedProductionSha:commit,productionPrivacyGatePassed:true,repositoryMatches:true,productionBranchIsMain:true,currentWorkerSettingsRead:true,currentWorkerLogpush:false,currentWorkerTailConsumerCount:0});
test.each([true,false])("accept complete strict production and preview evidence (enabled=%s)",enabled=>{
 const result=normalizeProduction(prod(enabled),input(enabled));
 expect(Object.keys(result)).toEqual(["github-pages","cloudflare-production"]);
 expect(result["github-pages"]).toEqual({status:"passed",sha:commit,year:input(enabled).year,postcode:gate(enabled)});
 expect(normalizePreview(preview(enabled),{...input(enabled),url})).toEqual({status:"passed",sha:commit,year:input(enabled).year,...gate(enabled)});
});
test.each([
 ["diagnostic",r=>{r.expectedProduction=null;}],
 ["wrong SHA",r=>{r.hosts[0].build.sha=other;}],
 ["single host",r=>{r.hosts.pop();}],
 ["duplicate viewport",r=>{r.hosts[0].browsers[0].viewport="mobile";}],
 ["missing viewport",r=>{r.hosts[0].browsers.pop();}],
 ["browser failure",r=>{r.hosts[1].errors.push("failed");}],
 ["private asset exposed",r=>{r.hosts[0].excluded[0].status=200;}],
 ["wrong snapshot exposure",r=>{r.hosts[0].snapshotStatus=404;}],
 ["wrong snapshot digest",r=>{r.expectedProduction.postcode.snapshotSha256="0".repeat(64);}],
 ["unexpected postcode requests",r=>{r.hosts[0].browsers[0].postcodeRequests=3;}],
 ["empty postcode results",r=>{r.hosts[0].browsers[0].counts.initialCount=0;}]
])("reject incomplete production: %s",(_name,mutate)=>{const r=prod();mutate(r);expect(()=>normalizeProduction(r,input(true))).toThrow();});
test.each([
 ["wrong observed commit",r=>{r.cases[0].observedBuildSha=other;}],
 ["failed viewport",r=>{r.cases[0].status="failed";}],
 ["wrong year",r=>{r.cases[0].year=2026;}],
 ["wrong snapshot",r=>{r.expectedSnapshot="0".repeat(64);}],
 ["missing viewport",r=>{r.cases.pop();}],
 ["public file exposed",r=>{r.cases[0].publicPathStatus["README.md"]=200;}]
])("reject incomplete preview: %s",(_name,mutate)=>{const r=preview();mutate(r);expect(()=>normalizePreview(r,{...input(true),url})).toThrow();});
test("privacy requires exact deployed commit and explicit successful privacy gate",()=>{
 expect(normalizePrivacy(privacy(),commit)).toEqual({status:"passed",sha:commit});
 for(const patch of [{observedProductionSha:other},{productionPrivacyGatePassed:false},{expectedProductionSha:null},{currentWorkerLogpush:true},{currentWorkerTailConsumerCount:1}]){
  expect(()=>normalizePrivacy({...privacy(),...patch},commit)).toThrow();
 }
});

test("partial diagnostics retain successful host observations but strict proof still fails",()=>{
 const r=prod();r.hosts[1].errors.push("failed");
 expect(diagnoseProduction(r,input(true))).toEqual({"github-pages":"checks-passed-in-failed-run","cloudflare-production":"checks-incomplete"});
 expect(()=>normalizeProduction(r,input(true))).toThrow();
 r.expectedProduction.sha=other;
 expect(()=>diagnoseProduction(r,input(true))).toThrow();
});
