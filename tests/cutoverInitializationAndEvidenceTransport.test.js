import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {initializeCutoverState} from "../scripts/ci/cutoverStateInitialization.js";
import {createTerminalEvidenceReader} from "../scripts/ci/cutoverTerminalEvidence.js";
import {newLedger} from "../scripts/ci/cutoverLedger.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
import {STATE_BRANCH,STATE_PATH} from "../scripts/ci/cutoverStore.js";
const main="a".repeat(40),tree="b".repeat(40),commit="c".repeat(40),blob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const intent={now:Date.parse(CUTOVER.start)-1,armed:false,confirmation:"initialize-calendar-2027",mainSha:main,token:"test"};
const reply=(data,status=200)=>({ok:status<300,status,json:async()=>data});
function initFixture(mode="ok"){
 const calls=[];let mainReads=0,created=false;
 const bytes=Buffer.from(JSON.stringify(newLedger(),null,2)+"\n"),ref="refs/heads/"+STATE_BRANCH;
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/greater-london-markets-events-calendar")[1],body=opts.body?JSON.parse(opts.body):null;
  calls.push({path,method:opts.method,body});
  if(path==="/branches/main"){mainReads++;return reply({commit:{sha:mode==="main-moved"&&mainReads>1?commit:main}});}
  if(path==="/git/ref/heads/"+STATE_BRANCH)return created?reply({ref,object:{sha:mode==="advanced"?main:commit}}):reply(null,404);
  if(path.startsWith("/git/ref/heads/ops/calendar-2027-"))return mode==="release-branch"?reply({object:{sha:main}}):reply(null,404);
  if(path.startsWith("/pulls?"))return reply(mode==="release-pr"?[{}]:[]);
  if(path==="/git/commits/"+main)return reply({sha:main,tree:{sha:mode==="bad-base"?"bad":tree}});
  if(path==="/git/trees")return reply({sha:mode==="bad-tree"?"bad":tree},201);
  if(path==="/git/commits")return reply({sha:mode==="bad-commit"?"bad":commit},201);
  if(path==="/git/refs"){created=true;if(mode==="lost")throw Error("lost response");return reply({ref,object:{sha:mode==="wrong-ref"?main:commit}},201);}
  if(path==="/contents/"+STATE_PATH+"?ref="+commit)return reply({type:"file",path:STATE_PATH,sha:blob(bytes),encoding:"base64",content:mode==="tampered"?"":bytes.toString("base64")});
  return reply(null,500);
 };
 return {calls,fetchImpl,bytes};
}
test("initialize only via one create-ref POST with canonical ledger and readback",async()=>{
 const f=initFixture();
 expect(await initializeCutoverState({...intent,fetchImpl:f.fetchImpl})).toEqual({branch:STATE_BRANCH,commit,blobSha:blob(f.bytes)});
 const writes=f.calls.filter(c=>c.method!=="GET");
 expect(writes.map(c=>c.path)).toEqual(["/git/trees","/git/commits","/git/refs"]);
 expect(writes[0].body.tree).toEqual([{path:STATE_PATH,mode:"100644",type:"blob",content:f.bytes.toString()}]);
 expect(writes[1].body.parents).toEqual([main]);
 expect(writes[2].body).toEqual({ref:"refs/heads/"+STATE_BRANCH,sha:commit});
});
test.each([["release-branch","Release branch"],["release-pr","Release PR"],["bad-base","Invalid base"],["bad-tree","Invalid state tree"],["bad-commit","Invalid state commit"],["main-moved","Main changed"],["wrong-ref","creation uncertain"],["tampered","readback mismatch"],["advanced","advanced unexpectedly"],["lost","lost response"]])("initialization rejects %s without blind ref retry",async(mode,message)=>{
 const f=initFixture(mode);
 await expect(initializeCutoverState({...intent,fetchImpl:f.fetchImpl})).rejects.toThrow(message);
 expect(f.calls.filter(c=>c.path==="/git/refs")).toHaveLength(["wrong-ref","tampered","advanced","lost"].includes(mode)?1:0);
 expect(f.calls.every(c=>["GET","POST"].includes(c.method))).toBe(true);
});
const artifact={kind:"production",runId:8,runAttempt:1,artifactId:9,workflowSha:main,digest:"sha256:"+"f".repeat(64)};
const record={schemaVersion:1,release:"calendar-2027",revision:0,attempt:1,at:"2027-01-01T00:00:00.000Z",commit:main,year:2026,postcode:{enabled:false,snapshotSha256:null},hosts:{"github-pages":"unconfirmed","cloudflare-production":"unconfirmed"},privacy:"unconfirmed",artifacts:[],diagnostics:{hosts:{"github-pages":"checks-passed-in-failed-run","cloudflare-production":"checks-incomplete"},artifact}};
function evidenceFixture(mode="ok"){
 const r=JSON.parse(JSON.stringify(record));
 if(mode==="invalid-record")r.revision=-1;
 if(mode==="invalid-artifact")r.artifacts=[{...artifact,runId:0}];
 if(mode==="invalid-diagnostic")r.diagnostics.artifact.workflowSha=commit;
 if(mode==="duplicate-diagnostic")r.artifacts=[artifact];
 const bytes=Buffer.from(JSON.stringify(r)+"\n"),digest=createHash("sha256").update(bytes).digest("hex"),name=digest+".json",path="cutover-state/deployment-evidence/"+name;
 const file={type:"file",name,path,sha:blob(bytes),encoding:"base64",size:bytes.length,content:bytes.toString("base64")};
 const calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,opts});
  if(url.includes("/git/ref/heads/"))return reply({ref:mode==="bad-ref"?"wrong":"refs/heads/"+STATE_BRANCH,object:{sha:commit}});
  if(url.endsWith("/deployment-evidence?ref="+commit)){
   if(mode==="missing")return reply(null,404);
   if(mode==="http")return reply(null,500);
   return reply(mode==="bad-list"?{}:[{...file,...(mode==="bad-name"?{name:"wrong"}:{})}]);
  }
  if(url.endsWith("/"+path+"?ref="+commit))return reply({...file,...(mode==="identity"?{sha:main}:{}),...(mode==="integrity"?{size:0}:{})});
  throw Error("Unexpected URL");
 };
 return {read:createTerminalEvidenceReader({token:"test",fetchImpl}),calls,digest};
}
test("read pinned diagnostic evidence with exact blob/digest and no mutation",async()=>{
 const f=evidenceFixture();
 expect(await f.read()).toEqual([{commit:main,revision:0,at:record.at,hosts:record.hosts,privacy:record.privacy,artifacts:[],diagnostics:record.diagnostics,digest:"sha256:"+f.digest}]);
 expect(f.calls.every(c=>c.opts.method==="GET"&&c.opts.redirect==="error")).toBe(true);
 expect(f.calls.slice(1).every(c=>c.url.endsWith("?ref="+commit))).toBe(true);
});
test("absent evidence directory is explicitly empty",async()=>expect(await evidenceFixture("missing").read()).toEqual([]));
test.each([["bad-ref","Untrusted"],["http","failed or incomplete"],["bad-list","Unexpected evidence listing"],["bad-name","Unexpected evidence file"],["identity","identity mismatch"],["integrity","integrity mismatch"],["invalid-record","Invalid evidence record"],["invalid-artifact","Invalid evidence artifact"],["invalid-diagnostic","Invalid diagnostic evidence"],["duplicate-diagnostic","Invalid diagnostic evidence"]])("reject %s evidence",async(mode,message)=>await expect(evidenceFixture(mode).read()).rejects.toThrow(message));
