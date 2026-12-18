/** @jest-environment node */
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHostedMonitoringContext,validateHostedMonitoringClearance} from "../scripts/evidence/sourceMonitoringHostedContext.js";

const config=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const empty={schemaVersion:1,sourceReviews:[]};
const candidate=config.sources.find(s=>s.mode==="scheduled-candidate");
const url=candidate.sourceId.slice(7);
const terms={sourceId:candidate.sourceId,url,kind:"source",allowed:true,reviewRef:"Synthetic review",reviewedAt:1000,expiresAt:2000};
const approved={sourceId:candidate.sourceId,layoutValidated:true,layoutReviewRef:"Synthetic layout",terms,robotsTerms:{...terms,kind:"robots",url:new URL(url).origin+"/robots.txt"}};
test("empty registry grants no clearance and explicit exact-source reviews are validated",()=>{
 expect(validateHostedMonitoringClearance(config,empty)).toEqual([]);
 expect(validateHostedMonitoringClearance(config,{...empty,sourceReviews:[approved]})).toEqual([approved]);
 expect(()=>validateHostedMonitoringClearance(config,{...empty,sourceReviews:[{...approved,layoutValidated:false}]})).toThrow("Invalid source layout clearance");
 expect(()=>validateHostedMonitoringClearance(config,{...empty,sourceReviews:[{...approved,robotsTerms:{...approved.robotsTerms,url}}]})).toThrow("Invalid exact-source terms clearance");
 expect(()=>validateHostedMonitoringClearance(config,{...empty,sourceReviews:[approved,approved]})).toThrow("Invalid source review input");
});
test("committed clearance registry has no approved sources",()=>{
 expect(JSON.parse(readFileSync("docs/architecture/source-monitoring-clearance.json","utf8"))).toEqual(empty);
});
let root;
function fixture(){
 root=mkdtempSync(join(tmpdir(),"monitoring-context-"));
 const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
 git("init");git("config","user.name","Fixture");git("config","user.email","fixture@example.org");git("config","commit.gpgsign","false");
 mkdirSync(join(root,"docs/architecture"),{recursive:true});
 mkdirSync(join(root,"scripts/evidence"),{recursive:true});
 writeFileSync(join(root,"docs/architecture/source-monitoring-pilot.json"),JSON.stringify(config));
 writeFileSync(join(root,"docs/architecture/source-monitoring-clearance.json"),JSON.stringify(empty));
 writeFileSync(join(root,".gitignore"),"ignored.json\n");
 writeFileSync(join(root,"scripts/evidence/publishedClaimReport.js"),'console.log(JSON.stringify({summary:{year:2027,totalClaims:1},rows:[{claimKey:"fixture",productionId:"event"}]}));\n');
 git("add",".");git("commit","-m","fixture");
 return {commit:git("rev-parse","HEAD"),git,load:createHostedMonitoringContext({root})};
}
afterEach(()=>{if(root){rmSync(root,{recursive:true,force:true});root=null;}});
test("loads a pinned checkout and isolates cached context from caller mutation",async()=>{
 const f=fixture(),first=await f.load(f.commit);
 expect(first).toMatchObject({commitSha:f.commit,sourceReviews:[],config:{enabled:false,approvedForNetwork:false},report:{summary:{totalClaims:1}}});
 first.config.enabled=true;first.report.rows.length=0;
 expect((await f.load(f.commit)).config.enabled).toBe(false);
 expect((await f.load(f.commit)).report.rows).toHaveLength(1);
 await expect(f.load("b".repeat(40))).rejects.toThrow("does not match requested commit");
});
test("rejects dirty tracked, untracked and ignored audit inputs even after caching",async()=>{
 const f=fixture();await f.load(f.commit);
 const path=join(root,"docs/architecture/source-monitoring-clearance.json");
 writeFileSync(path,"{}");
 await expect(f.load(f.commit)).rejects.toThrow("checkout is not clean");
 f.git("restore","docs/architecture/source-monitoring-clearance.json");
 const untracked=join(root,"scripts/evidence/untracked.json");writeFileSync(untracked,"{}");
 await expect(f.load(f.commit)).rejects.toThrow("checkout is not clean");rmSync(untracked);
 writeFileSync(join(root,"scripts/evidence/ignored.json"),"{}");
 await expect(f.load(f.commit)).rejects.toThrow("audit inputs are not clean");
});
test("rejects malformed claim report instead of accepting empty coverage",async()=>{
 const f=fixture();
 writeFileSync(join(root,"scripts/evidence/publishedClaimReport.js"),'console.log(JSON.stringify({summary:{year:2027,totalClaims:0},rows:[]}));\n');
 f.git("add",".");f.git("commit","-m","invalid report");
 await expect(f.load(f.git("rev-parse","HEAD"))).rejects.toThrow("Invalid authoritative monitoring claim report");
});
