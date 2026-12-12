import {createMergeRehearsalPreflight} from "../scripts/ci/cutoverMergeRehearsalPreflight.js";
import {REHEARSAL_BASE,REHEARSAL_REPO} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const main="a".repeat(40),base="b".repeat(40),rulesetId=321;
const rules=[{type:"deletion"},{type:"non_fast_forward"},{type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,required_status_checks:["build-test-lint","annual-metadata-provenance"].map(context=>({context,integration_id:15368}))}}];
function fixture(mode="ok"){
 const calls=[];let mainReads=0;
 const response=data=>({ok:true,json:async()=>data,text:async()=>JSON.stringify(data)});
 const rule=(id,include)=>({id,target:"branch",source:REHEARSAL_REPO,enforcement:"active",bypass_actors:[],conditions:{ref_name:{include:[include],exclude:[]}},rules});
 const fetchImpl=async(url,opts)=>{
  calls.push({url,opts});expect(opts.method).toBe("GET");
  if(!url.startsWith("https://api.github.com/")){
   expect(opts.headers.Authorization).toBeUndefined();
   const sha=mode==="stale-host"&&url.includes("workers.dev")?base:main;
   const deployedAt=mode==="invalid-time"?"2026-02-30 12:00 UTC":"2026-12-12 22:40 UTC";
   const raw=url.includes("github.io")?'globalThis.CALENDAR_BUILD_INFO = { sha: "'+sha+'", deployedAt: "'+deployedAt+'" };':"globalThis.CALENDAR_BUILD_INFO = "+JSON.stringify({sha,deployedAt})+";";
   return {ok:true,text:async()=>raw};
  }
  expect(opts.headers.Authorization).toBe("Bearer test");
  if(url.endsWith("/branches/main"))return response({name:"main",protected:true,commit:{sha:mode==="main-moved"&&++mainReads>1?base:main}});
  if(url.includes("/rules/branches/"))return response(rules);
  if(url.endsWith("/rulesets/28251953"))return response(rule(28251953,"~DEFAULT_BRANCH"));
  if(url.endsWith("/rulesets/"+rulesetId))return response(rule(rulesetId,"refs/heads/"+(mode==="wrong-rule"?"main":REHEARSAL_BASE)));
  return response({name:REHEARSAL_BASE,protected:mode!=="unprotected",commit:{sha:base}});
 };
 return {calls,reader:createMergeRehearsalPreflight({token:"test",rulesetId,fetchImpl})};
}
test("capture exact protected base and both public identities without forwarding credential",async()=>{
 const f=fixture();await expect(f.reader.capture(main)).resolves.toEqual({mainSha:main,baseSha:base,rulesetId,hosts:{pages:{sha:main,deployedAt:"2026-12-12 22:40 UTC"},cloudflare:{sha:main,deployedAt:"2026-12-12 22:40 UTC"}}});expect(f.calls).toHaveLength(8);
});
test.each([["wrong-rule","Ruleset not limited"],["unprotected","not protected"],["stale-host","deployment identity"],["main-moved","changed during"],["invalid-time","timestamp"]])("fail closed on %s",async(mode,message)=>{await expect(fixture(mode).reader.capture(main)).rejects.toThrow(message);});
test("cannot select production main ruleset as rehearsal ruleset",()=>{expect(()=>createMergeRehearsalPreflight({token:"test",rulesetId:28251953})).toThrow("Invalid");});
