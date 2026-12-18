/** @jest-environment node */
import {createMonitoringMergeInspector} from "../scripts/evidence/sourceMonitoringMergeInspector.js";
const a="a".repeat(40),b="b".repeat(40),c="c".repeat(40),repo="SachinKainth/greater-london-markets-events-calendar";
function fixture(){
 const pr={number:12,state:"closed",merged:true,merge_commit_sha:c,head:{sha:b,ref:"ops/source-monitoring-evidence-"+b,repo:{full_name:repo}},base:{ref:"main",repo:{full_name:repo}}};
 const check={name:"build",head_sha:b,app:{slug:"github-actions"},status:"completed",conclusion:"success"};
 const routes=new Map([["/pulls/12",pr],["/git/commits/"+c,{sha:c,parents:[{sha:a}]}],["/commits/"+b+"/check-runs?filter=latest&per_page=100",{total_count:1,check_runs:[check]}],["/compare/"+c+"..."+b+"?per_page=1",{status:"ahead",merge_base_commit:{sha:c},base_commit:{sha:c},behind_by:0,ahead_by:1}]]);
 const fetchImpl=jest.fn(async(url,options)=>{expect(options.method).toBe("GET");expect(options.redirect).toBe("error");const path=url.split(repo)[1];return new Response(JSON.stringify(routes.get(path)??{}),{status:routes.has(path)?200:404});});
 return {pr,check,routes,...createMonitoringMergeInspector({token:"fixture",requiredChecks:["build"],fetchImpl})};
}
test("confirms exact squash parent and required check",async()=>{
 const f=fixture();expect(await f.inspectMerge(12)).toEqual({state:"closed",merged:true,baseBranch:"main",headCommit:b,baseCommit:a,mergeCommit:c,requiredChecksPassed:true});
 expect(await f.isAncestor(c,b)).toBe(true);expect(await f.isAncestor(c,c)).toBe(true);
});
test("rejects wrong PR identity, incomplete checks and failed checks",async()=>{
 const f=fixture();f.check.conclusion="failure";await expect(f.inspectMerge(12)).rejects.toThrow("check not confirmed");
 f.check.conclusion="success";f.routes.get("/commits/"+b+"/check-runs?filter=latest&per_page=100").total_count=2;
 await expect(f.inspectMerge(12)).rejects.toThrow("Incomplete");
 f.pr.head.ref="other";await expect(f.inspectMerge(12)).rejects.toThrow("identity mismatch");
});
test("open and abandoned PRs are not published",async()=>{
 const f=fixture();Object.assign(f.pr,{state:"open",merged:false});expect(await f.inspectMerge(12)).toEqual({state:"open",merged:false});
 f.pr.state="closed";expect(await f.inspectMerge(12)).toEqual({state:"closed",merged:false});
});
test("divergent main is not ancestry proof",async()=>{
 const f=fixture();f.routes.get("/compare/"+c+"..."+b+"?per_page=1").status="diverged";expect(await f.isAncestor(c,b)).toBe(false);
});
