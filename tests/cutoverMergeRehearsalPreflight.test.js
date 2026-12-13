import {createMergeRehearsalPreflight} from "../scripts/ci/cutoverMergeRehearsalPreflight.js";
import {REHEARSAL_BASE,REHEARSAL_REPO} from "../scripts/ci/cutoverMergeRehearsalGuards.js";
const main="a".repeat(40),base="b".repeat(40),rulesetId=321;
const rules=[{type:"deletion"},{type:"non_fast_forward"},{type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,do_not_enforce_on_create:false,required_status_checks:["build-test-lint","annual-metadata-provenance"].map(context=>({context,integration_id:15368}))}}];
const revision="2026-12-12T23:56:13.395Z";
const attestation={main:{id:28251953,updatedAt:revision},rehearsal:{id:rulesetId,updatedAt:revision}};
function fixture(mode="ok",ownerAttestation=null){
 const calls=[];let mainReads=0;
 const response=data=>({ok:true,json:async()=>data,text:async()=>JSON.stringify(data)});
 const rule=(id,include)=>({id,target:"branch",source:REHEARSAL_REPO,enforcement:"active",updated_at:mode==="revision-drift"?"2026-12-13T00:00:00Z":revision,...(mode==="hidden-bypass"||mode==="revision-drift"?{}:{bypass_actors:mode==="bypass-present"?[{actor_id:1}]:[]}),conditions:{ref_name:{include:[include],exclude:[]}},rules});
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
  if(url.includes("/compare/")){
   const chain=[...["56960723f45485f0fb027242ef98490bc7ca52be","6e3eb715d48ade4eca11496521b852ee8d4b0c4e","22a389b4f9313a52e8e449faaf8743407159c667"],main];
   if(mode==="wrong-chain")chain[1]="c".repeat(40);
   if(mode==="extra-repair")chain.push("d".repeat(40));
   const commits=chain.map((sha,i)=>({sha,parents:[{sha:mode==="wrong-parent"&&i===2?base:i===0?base:chain[i-1]}]}));
   return response({status:"ahead",behind_by:0,merge_base_commit:{sha:base},ahead_by:chain.length,commits,files:[{filename:mode==="unexpected-diff"?"config/calendar.config.js":"scripts/ci/drill-cutover-protected-merge.mjs",status:"modified"}]});
  }
  if(url.includes("/rules/branches/"))return response(rules);
  if(url.endsWith("/rulesets/28251953"))return response(rule(28251953,"~DEFAULT_BRANCH"));
  if(url.endsWith("/rulesets/"+rulesetId))return response(rule(rulesetId,"refs/heads/"+(mode==="wrong-rule"?"main":REHEARSAL_BASE)));
  return response({name:REHEARSAL_BASE,protected:mode!=="unprotected",commit:{sha:base}});
 };
 return {calls,reader:createMergeRehearsalPreflight({token:"test",rulesetId,ownerAttestation,fetchImpl})};
}
test("capture exact protected base and both public identities without forwarding credential",async()=>{
 const f=fixture();await expect(f.reader.capture(main)).resolves.toEqual({mainSha:main,baseSha:base,rulesetId,hosts:{pages:{sha:main,deployedAt:"2026-12-12 22:40 UTC"},cloudflare:{sha:main,deployedAt:"2026-12-12 22:40 UTC"}}});expect(f.calls).toHaveLength(8);
});
test.each([["wrong-rule","Ruleset not limited"],["unprotected","not protected"],["stale-host","deployment identity"],["main-moved","changed during"],["invalid-time","timestamp"]])("fail closed on %s",async(mode,message)=>{await expect(fixture(mode).reader.capture(main)).rejects.toThrow(message);});
test("cannot select production main ruleset as rehearsal ruleset",()=>{expect(()=>createMergeRehearsalPreflight({token:"test",rulesetId:28251953})).toThrow("Invalid");});

test("hidden bypass list requires exact independently reviewed revision",async()=>{
 await expect(fixture("hidden-bypass").reader.capture(main)).rejects.toThrow("bypass evidence unavailable");
 await expect(fixture("hidden-bypass",attestation).reader.capture(main)).resolves.toMatchObject({bypassEvidence:{main:"owner-attested-revision",rehearsal:"owner-attested-revision"}});
});
test.each([["revision-drift","revision changed"],["bypass-present","has bypass actors"]])("owner attestation rejects %s",async(mode,message)=>{
 await expect(fixture(mode,attestation).reader.capture(main)).rejects.toThrow(message);
});
test("allow only exact reviewed repair chain plus final driver repair",async()=>{
 await expect(fixture().reader.verifySeed(base,main)).resolves.toBeUndefined();
 for(const mode of ["unexpected-diff","wrong-chain","wrong-parent","extra-repair"])await expect(fixture(mode).reader.verifySeed(base,main)).rejects.toThrow("outside reviewed driver repair");
});
