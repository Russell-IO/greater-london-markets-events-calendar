import {createCutoverVerification} from "../scripts/ci/cutoverVerification.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
import {buildCandidate} from "../scripts/ci/cutoverCandidate.js";
const base="a".repeat(40),head="b".repeat(40),url="https://abc123-greater-london-markets-events-calendar.sachinkainth.workers.dev/";
const privatePaths=["README.md","scripts/metadata/stage_public_site.py","docs/architecture/postcode-published-lock.json"];
const counts={initialCount:10,boroughCount:5,quarterCount:3,freeCount:2};
const gate={enabled:false,snapshotSha256:null};
const prod={schemaVersion:2,expectedProduction:{sha:base,year:2026,postcode:gate},hosts:[
 ["github-pages","https://sachinkainth.github.io/greater-london-markets-events-calendar/"],
 ["cloudflare-production","https://greater-london-markets-events-calendar.sachinkainth.workers.dev/"]
].map(([name,url])=>({name,url,requireStaged:true,expectedSha:base,build:{sha:base},year:2026,staged:true,errors:[],excluded:privatePaths.map(path=>({path,status:404})),snapshotStatus:404,browsers:["desktop","mobile"].map(viewport=>({viewport,publicGate:"disabled",postcodeRequests:0}))}))};
const privacy={schemaVersion:1,status:"success",expectedProductionSha:base,observedProductionSha:base,productionPrivacyGatePassed:true,repositoryMatches:true,productionBranchIsMain:true,currentWorkerSettingsRead:true,currentWorkerLogpush:false,currentWorkerTailConsumerCount:0};
const preview={schemaVersion:1,target:{url,sha:head,mode:"enabled"},expectedSnapshot:CUTOVER.snapshot,cases:["desktop","mobile"].map(viewport=>({viewport,status:"passed",observedBuildSha:head,year:2027,httpStatus:200,finalOrigin:new URL(url).origin,publicPathStatus:Object.fromEntries(privatePaths.map(p=>[p,404])),staticRequests:2,counts}))};
const baseFiles={"config/calendar.config.js":"export const ACTIVE_YEAR = 2026;\n","config/postcode.config.js":"export const POSTCODE_RELEASE = Object.freeze({enabled:false,snapshotSha256:null});\n"};
const candidate={baseSha:base,headSha:head,mainSha:base,pull:{state:"open",draft:false,baseRef:"main",baseSha:base,headSha:head,sameRepository:true},baseFiles,headFiles:buildCandidate("activate",baseFiles),changedFiles:Object.keys(baseFiles).map(path=>({path,status:"modified"})),checks:[
 ["CI & Deploy","build-test-lint"],["Annual metadata provenance","annual-metadata-provenance"],["Calendar search browser checks","browser-search"],["Annual cutover planner dry run","plan"]
].map(([workflow,job])=>({workflow,job,headSha:head,event:"pull_request",integrationId:15368,status:"completed",conclusion:"success"}))};
const intent={mode:"activate",baseSha:base,headSha:head,prNumber:7};
function fixture(){
 const calls=[];
 const dispatcher={dispatch:async t=>{calls.push(["dispatch",t]);return {...t,runId:1,notBefore:"2026-12-12T00:00:00Z"};},wait:async t=>{calls.push(["wait",t.kind]);},assertMain:async s=>{calls.push(["main",s]);}};
 const reader={read:async t=>({report:{production:prod,privacy,preview}[t.kind],evidence:{kind:t.kind,workflowSha:t.workflowSha}})};
 const github={collect:async()=>candidate};
 const resolvePreview=async()=>({status:"ready",url});
 const make=(opts={})=>createCutoverVerification({dispatcher,reader,github,resolvePreview,...opts});
 return {make,calls,dispatcher,reader};
}
test("fresh production and privacy evidence both required and main rechecked",async()=>{
 const f=fixture();
 const r=await f.make().verifyProduction({sha:base,year:2026,enabled:false});
 expect(Object.keys(r.hosts)).toEqual(["github-pages","cloudflare-production"]);
 expect(r.privacy).toEqual({status:"passed",sha:base});
 expect(r.evidence.map(e=>e.kind)).toEqual(["production","privacy"]);
 expect(f.calls.filter(c=>c[0]==="dispatch").map(c=>c[1].kind)).toEqual(["production","privacy"]);
 expect(f.calls.at(-1)).toEqual(["main",base]);
});
test("one failed verification cannot produce full success; other result retained",async()=>{
 const f=fixture();
 const r=await f.make({reader:{read:async t=>{if(t.kind==="privacy")throw Error("failed");return f.reader.read(t);}}}).verifyProduction({sha:base,year:2026,enabled:false});
 expect(r.privacy.status).toBe("failed");
 expect(r.evidence.map(e=>e.kind)).toEqual(["production"]);
 await expect(f.make({dispatcher:{...f.dispatcher,assertMain:async()=>{throw Error("main changed");}}}).verifyProduction({sha:base,year:2026,enabled:false})).rejects.toThrow("main changed");
});
test("candidate ready only after fresh hosted preview and repeated exact PR evidence",async()=>{
 const f=fixture();let reads=0;
 const r=await f.make({github:{collect:async()=>{reads++;return candidate;}}}).verifyCandidate(intent);
 expect(reads).toBe(2);
 expect(r.status).toBe("ready");
 expect(r.preview).toEqual({status:"passed",sha:head,year:2027,enabled:true,snapshotSha256:CUTOVER.snapshot});
 expect(f.calls[0]).toEqual(["dispatch",{kind:"preview",workflowSha:base,preview:{url,sha:head,mode:"enabled"}}]);
});
test.each([["missing",[], "pending"],["running",candidate.checks.map(c=>({...c,status:"pending"})),"pending"],["failed",candidate.checks.map(c=>({...c,conclusion:"not-success"})),"failed"],["duplicate",[...candidate.checks,candidate.checks[0]],"failed"]])("candidate checks %s prevent preview dispatch",async(_name,checks,status)=>{
 const f=fixture();
 expect(await f.make({github:{collect:async()=>({...candidate,checks})}}).verifyCandidate(intent)).toEqual({status});
 expect(f.calls).toHaveLength(0);
});
test("pending preview and stale candidate do not authorize merge",async()=>{
 const f=fixture();
 expect(await f.make({resolvePreview:async()=>({status:"pending"})}).verifyCandidate(intent)).toEqual({status:"pending"});
 let n=0;
 expect(await f.make({github:{collect:async()=>++n===1?candidate:{...candidate,mainSha:head}}}).verifyCandidate(intent)).toEqual({status:"failed"});
 await expect(f.make({reader:{read:async()=>({report:{}})}}).verifyCandidate(intent)).rejects.toThrow();
});

test("failed-run diagnostic proof never becomes authoritative production evidence",async()=>{
 const f=fixture(),report=JSON.parse(JSON.stringify(prod));report.hosts[1].errors.push("failed");
 const r=await f.make({collectEvidence:async kind=>kind==="production"?{report,diagnosticOnly:true,evidence:{kind,workflowSha:base}}:f.reader.read({kind,workflowSha:base})}).verifyProduction({sha:base,year:2026,enabled:false});
 expect(r.hosts).toEqual({});
 expect(r.evidence.map(e=>e.kind)).toEqual(["privacy"]);
 expect(r.diagnostics.hosts).toEqual({"github-pages":"checks-passed-in-failed-run","cloudflare-production":"checks-incomplete"});
});
