// Live read-only protection and public deployment baseline for the synthetic
// rehearsal. Never creates a branch, dispatches a workflow, or merges a PR.
import {REHEARSAL_BASE,REHEARSAL_REPO,assertRehearsalRules} from "./cutoverMergeRehearsalGuards.js";
const api="https://api.github.com/repos/"+REHEARSAL_REPO;
const hosts={
 pages:"https://sachinkainth.github.io/greater-london-markets-events-calendar/js/build-meta.js",
 cloudflare:"https://greater-london-markets-events-calendar.sachinkainth.workers.dev/js/build-meta.js"
};
export class RehearsalPreflightError extends Error {}
const need=(ok,msg)=>{if(!ok)throw new RehearsalPreflightError(msg);};
// GitHub omits bypass_actors from read-only credentials. Match the exact
// owner-inspected ruleset revision, not an assumed empty list.
function verifyBypass(ruleset,attestation){
 if(!attestation){
  need(Array.isArray(ruleset.bypass_actors)&&ruleset.bypass_actors.length===0,"Ruleset bypass evidence unavailable");
  return "live";
 }
 need(attestation.id===ruleset.id&&Number.isFinite(Date.parse(attestation.updatedAt))&&Date.parse(attestation.updatedAt)===Date.parse(ruleset.updated_at),"Owner-verified ruleset revision changed");
 need(ruleset.bypass_actors===undefined||(Array.isArray(ruleset.bypass_actors)&&ruleset.bypass_actors.length===0),"Ruleset has bypass actors");
 return ruleset.bypass_actors===undefined?"owner-attested-revision":"live";
}
const repairPaths=new Set([
 "scripts/ci/cutoverMergeRehearsalPreflight.js",
 "scripts/ci/cutoverMergeRehearsalOperations.js",
 "scripts/ci/cutoverProtectedMergeDrill.js",
 "tests/cutoverProtectedMergeDrill.test.js",
 "tests/cutoverMergeRehearsalOperations.test.js",
 "scripts/ci/drill-cutover-protected-merge.mjs",
 "tests/cutoverMergeRehearsalPreflight.test.js",
 "docs/architecture/annual-cutover-protected-merge-rehearsal.md"
]);
// Reviewed squash commits #825, #827 and #828, in exact order.
const reviewedRepairs=["56960723f45485f0fb027242ef98490bc7ca52be","6e3eb715d48ade4eca11496521b852ee8d4b0c4e","22a389b4f9313a52e8e449faaf8743407159c667"];
const sha=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
export function createMergeRehearsalPreflight({token,rulesetId,ownerAttestation=null,fetchImpl=globalThis.fetch}){
 need(typeof token==="string"&&token.length>0&&Number.isSafeInteger(rulesetId)&&rulesetId>0&&rulesetId!==28251953,"Invalid rehearsal preflight configuration");
 async function get(path){
  let res;
  try{res=await fetchImpl(api+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});}
  catch{throw new RehearsalPreflightError("Rehearsal API read failed");}
  need(res.ok,"Rehearsal API HTTP "+res.status+" at "+path.split("?")[0]);
  need(!res.headers?.get("link")?.includes('rel="next"'),"Rehearsal API evidence incomplete");
  return res.json();
 }
 async function hosted(name,expected){
  let res;
  try{res=await fetchImpl(hosts[name]+"?verify="+expected,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"Cache-Control":"no-cache",Accept:"application/javascript, text/javascript, */*"}});}
  catch{throw new RehearsalPreflightError("Public rehearsal baseline unavailable");}
  need(res.ok,"Public rehearsal baseline HTTP "+res.status);
  const raw=await res.text();
  need(raw.length<=8192,"Unexpected public build metadata size");
  // Pages emits a JavaScript object literal with unquoted keys; Cloudflare
  // emits JSON. Accept only these exact generated formats, never eval.
  const match=raw.match(/^\s*globalThis\.CALENDAR_BUILD_INFO\s*=\s*\{\s*(?:"sha"|sha)\s*:\s*"([a-f0-9]{40})"\s*,\s*(?:"deployedAt"|deployedAt)\s*:\s*"([0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} UTC)"\s*\}\s*;\s*$/);
  need(match,"Invalid public build metadata");
  need(match[1]===expected,"Production deployment identity not at expected main");
  const timestamp=Date.parse(match[2]);
  need(Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,16).replace("T"," ")+" UTC"===match[2],"Invalid public deployment timestamp");
  return {sha:match[1],deployedAt:match[2]};
 }
 async function capture(expectedMain){
  need(sha(expectedMain),"Invalid expected production main");
  const [main,branch,rules,ruleset,mainRules]=await Promise.all([
   get("/branches/main"),get("/branches/"+encodeURIComponent(REHEARSAL_BASE)),
   get("/rules/branches/"+encodeURIComponent(REHEARSAL_BASE)+"?per_page=100"),
   get("/rulesets/"+rulesetId),get("/rulesets/28251953")
  ]);
  need(main.name==="main"&&main.protected===true&&main.commit?.sha===expectedMain,"Production main changed or unprotected");
  need(mainRules.id===28251953&&mainRules.target==="branch"&&mainRules.enforcement==="active"&&mainRules.source===REHEARSAL_REPO&&mainRules.conditions?.ref_name?.include?.length===1&&mainRules.conditions.ref_name.include[0]==="~DEFAULT_BRANCH"&&mainRules.conditions.ref_name.exclude?.length===0,"Production ruleset identity changed");
  need(ruleset.id===rulesetId,"Unexpected rehearsal ruleset ID");
  const mainBypass=verifyBypass(mainRules,ownerAttestation?.main);
  try{assertRehearsalRules({branch:{...main,name:REHEARSAL_BASE},rules:mainRules.rules,ruleset:{...mainRules,bypass_actors:[],conditions:{ref_name:{include:["refs/heads/"+REHEARSAL_BASE],exclude:[]}}}});}
  catch(error){throw new RehearsalPreflightError("Main protection mismatch: "+error.message);}
  const rehearsalBypass=verifyBypass(ruleset,ownerAttestation?.rehearsal);
  // The pure guard requires an explicit empty array. It is supplied only
  // after verifying the matching owner-inspected revision above.
  let baseSha;
  try{baseSha=assertRehearsalRules({branch,rules,ruleset:{...ruleset,bypass_actors:[]}});}
  catch(error){throw new RehearsalPreflightError(error.message);}
  const bypassEvidence={main:mainBypass,rehearsal:rehearsalBypass};
  const [pages,cloudflare]=await Promise.all([hosted("pages",expectedMain),hosted("cloudflare",expectedMain)]);
  const after=await get("/branches/main");
  need(after.commit?.sha===expectedMain,"Production main changed during baseline capture");
  return {mainSha:expectedMain,baseSha,rulesetId,hosts:{pages,cloudflare},...(ownerAttestation?{bypassEvidence}:{})};
 }
 // A repair to the driver need not change the already protected base.
 // Restrict to exact original seed plus a narrow reviewed repair diff.
 async function verifySeed(seed,expectedMain){
  need(sha(seed)&&sha(expectedMain),"Invalid rehearsal seed identity");
  if(seed===expectedMain)return;
  const d=await get("/compare/"+seed+"..."+expectedMain);
  need(d.status==="ahead"&&d.behind_by===0&&d.merge_base_commit?.sha===seed&&(d.ahead_by===reviewedRepairs.length+1&&d.commits?.length===d.ahead_by&&reviewedRepairs.every((s,i)=>d.commits[i].sha===s)&&d.commits.every((c,i)=>c.parents?.length===1&&c.parents[0].sha===(i===0?seed:d.commits[i-1].sha))&&d.commits.at(-1).sha===expectedMain)&&d.files?.length>0&&d.files.length<=repairPaths.size&&d.files.every(f=>repairPaths.has(f.filename)&&f.status==="modified"),"Rehearsal seed differs outside reviewed driver repair");
 }
 return {capture,verifySeed};
}
