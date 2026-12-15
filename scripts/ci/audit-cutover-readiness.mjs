// Read-only GitHub readiness audit. Never emit credentials or raw API responses.
import process from "node:process";
import {writeFile} from "node:fs/promises";
const repository="SachinKainth/greater-london-markets-events-calendar";
const token=process.env.GH_TOKEN;
if(process.env.REQUIRE_ADMIN_TOKEN==="true"&&!token)throw new Error("ADMIN_TOKEN is missing; refusing anonymous fallback");
const report={schemaVersion:1,checkedAt:new Date().toISOString(),repository,scope:"GET only; repository settings and active branch rules; no mutation",checks:{},blockers:[]};
async function get(path){
 try{
  const response=await fetch("https://api.github.com/repos/"+repository+path,{headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(token?{Authorization:"Bearer "+token}:{})},redirect:"error",signal:AbortSignal.timeout(15000)});
  return {http:response.status,data:response.ok?await response.json():null};
 }catch{return {http:null,data:null};}
}
const [repo,branch,rules,protection,rulesets]=await Promise.all([get(""),get("/branches/main"),get("/rules/branches/main?per_page=100"),get("/branches/main/protection"),get("/rulesets?includes_parents=false&per_page=100")]);
const bool=value=>typeof value==="boolean"?value:null;
const contexts=values=>Array.isArray(values)?values.filter(v=>typeof v==="string").sort():[];
const check=(name,condition)=>{if(!condition)report.blockers.push(name);};
report.checks.repository={http:repo.http,defaultBranch:repo.data?.default_branch==="main",autoMerge:bool(repo.data?.allow_auto_merge),squashMerge:bool(repo.data?.allow_squash_merge)};
report.checks.branch={http:branch.http,protected:bool(branch.data?.protected),sha:/^[a-f0-9]{40}$/.test(branch.data?.commit?.sha??"")?branch.data.commit.sha:null};
const active=Array.isArray(rules.data)?rules.data:null;
report.checks.activeRules={http:rules.http,types:active?.map(r=>r.type).filter(x=>typeof x==="string").sort()??null,
 requiredChecks:contexts(active?.filter(r=>r.type==="required_status_checks").flatMap(r=>(r.parameters?.required_status_checks??[]).map(c=>c.context))),
 pullRequestReviews:active?.filter(r=>r.type==="pull_request").map(r=>({count:r.parameters?.required_approving_review_count??null,codeOwners:bool(r.parameters?.require_code_owner_review),lastPushApproval:bool(r.parameters?.require_last_push_approval)}))??null};
// Inventory only repository-owned rulesets, preserving existing settings for later reviewed edits.
const rows=Array.isArray(rulesets.data)?rulesets.data:null;
report.checks.repositoryRulesets={http:rulesets.http,complete:rows!==null&&rows.length<100,items:[]};
for(const row of (rows??[]).slice(0,20)){
 if(!Number.isSafeInteger(row.id)||row.id<=0)continue;
 const detail=await get("/rulesets/"+row.id);
 const d=detail.data;
 report.checks.repositoryRulesets.items.push({id:row.id,http:detail.http,target:d?.target??null,
  enforcement:d?.enforcement??null,sourceType:d?.source_type??null,
  include:contexts(d?.conditions?.ref_name?.include),exclude:contexts(d?.conditions?.ref_name?.exclude),
  ruleTypes:Array.isArray(d?.rules)?d.rules.map(x=>x.type).filter(x=>typeof x==="string").sort():null,
  bypassActorCount:Array.isArray(d?.bypass_actors)?d.bypass_actors.length:null,
  requiredStatusChecks:Array.isArray(d?.rules)?d.rules.filter(x=>x.type==="required_status_checks").map(x=>({
   strict:bool(x.parameters?.strict_required_status_checks_policy),
   checks:(x.parameters?.required_status_checks??[]).map(v=>({context:v.context,integrationId:v.integration_id??null}))
  })):null});
}
if((rows??[]).length>20)report.checks.repositoryRulesets.complete=false;
const p=protection.data;
report.checks.classicProtection={http:protection.http,requiredChecks:contexts(p?.required_status_checks?.contexts),
 strict:bool(p?.required_status_checks?.strict),enforceAdmins:bool(p?.enforce_admins?.enabled),
 requiredReviews:p?.required_pull_request_reviews?.required_approving_review_count??null,
 forcePushes:bool(p?.allow_force_pushes?.enabled),deletions:bool(p?.allow_deletions?.enabled)};
report.checks.configuration={appIdConfigured:Boolean(process.env.CUTOVER_APP_CLIENT_ID),appKeyConfigured:process.env.CUTOVER_APP_KEY_PRESENT==="true",actorIdConfigured:/^[1-9][0-9]*$/.test(process.env.CUTOVER_APP_ACTOR_ID??""),emailConfigured:process.env.CUTOVER_EMAIL_PRESENT==="true",armingVariablePresent:process.env.CUTOVER_ARMED_PRESENT==="true"};
check("repository-main-unverified",report.checks.repository.defaultBranch);
check("auto-merge-disabled",report.checks.repository.autoMerge===true);
check("squash-merge-disabled",report.checks.repository.squashMerge===true);
check("main-protection-unverified",report.checks.branch.protected===true);
check("active-rules-unavailable",active!==null);
check("repository-ruleset-details-incomplete",report.checks.repositoryRulesets.complete&&report.checks.repositoryRulesets.items.every(x=>x.http===200));
// This repository uses an active ruleset, not classic branch protection.
const requiredContexts=["build-test-lint","annual-metadata-provenance"];
const verifiedRuleset=report.checks.repositoryRulesets.items.some(item=>
 item.id===28251953&&item.http===200&&item.enforcement==="active"&&item.target==="branch"&&
 item.include.includes("~DEFAULT_BRANCH")&&item.exclude.length===0&&item.bypassActorCount===0&&
 item.ruleTypes?.includes("deletion")&&item.ruleTypes?.includes("non_fast_forward")&&
 item.requiredStatusChecks?.some(rule=>rule.strict===true&&requiredContexts.every(context=>
 rule.checks.some(c=>c.context===context&&c.integrationId===15368))));
const verifiedEffective=active?.some(r=>r.type==="required_status_checks"&&
 r.parameters?.strict_required_status_checks_policy===true&&requiredContexts.every(context=>
 r.parameters.required_status_checks?.some(c=>c.context===context&&c.integration_id===15368)));
report.checks.rulesetProtectionVerified=verifiedRuleset&&verifiedEffective===true;
check("required-ruleset-protection-unverified",report.checks.rulesetProtectionVerified);
check("classic-protection-status-unexpected",protection.http===404||protection.http===200);
check("unexpected-required-review-policy",(report.checks.activeRules.pullRequestReviews??[]).every(r=>r.count===0&&r.codeOwners!==true&&r.lastPushApproval!==true));
check("automation-app-not-configured",report.checks.configuration.appIdConfigured&&report.checks.configuration.appKeyConfigured&&report.checks.configuration.actorIdConfigured);
check("arming-variable-present-during-readiness-audit",!report.checks.configuration.armingVariablePresent);
check("notification-not-configured",report.checks.configuration.emailConfigured);
// Even a completely green inventory is not authorization: review exact check identities,
// bypass actors, review requirements, credential scope, and real end-to-end drills.
report.status="review-required";
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
