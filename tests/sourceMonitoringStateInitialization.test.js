/** @jest-environment node */
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {initialSharedMonitoringFiles,newSharedMonitoringState} from "../scripts/evidence/sourceMonitoringSharedStore.js";
import {initializeMonitoringDrill} from "../scripts/evidence/sourceMonitoringStateInitialization.js";
const branch="ops/source-monitoring-storage-drill-123-1",ref="refs/heads/"+branch;
const treeSha="a".repeat(40),commitSha="b".repeat(40),folderSha="c".repeat(40);
const blob=content=>createHash("sha1").update("blob "+Buffer.byteLength(content)+"\0").update(content).digest("hex");
function fixture({existing=false,corrupt=false,lost=false,conflict=false}={}){
 let present=existing,tree=[];
 const calls=[];
 const reply=(value,status=200)=>new Response(JSON.stringify(value),{status});
 const fetchImpl=jest.fn(async(url,options)=>{
  const path=new URL(url).pathname.split("/greater-london-markets-events-calendar")[1];
  const method=options.method,body=options.body?JSON.parse(options.body):null;
  calls.push({path,method,body});
  if(path==="/git/ref/heads/"+branch)return present?reply({ref,object:{type:"commit",sha:conflict?"d".repeat(40):commitSha}}):reply({},404);
  if(path==="/git/trees"&&method==="POST"){
   tree=body.tree.map(f=>({path:f.path,type:f.type,mode:f.mode,sha:blob(f.content)}));
   return reply({sha:treeSha},201);
  }
  if(path==="/git/trees/"+treeSha)return reply({sha:treeSha,truncated:false,tree:[{path:"source-monitoring-state",type:"tree",mode:"040000",sha:folderSha},...tree.map((f,i)=>corrupt&&i===0?{...f,sha:folderSha}:f)]});
  if(path==="/git/commits"&&method==="POST")return reply({sha:commitSha,tree:{sha:treeSha},parents:[]},201);
  if(path==="/git/commits/"+commitSha)return reply({sha:commitSha,tree:{sha:treeSha},parents:[]});
  if(path==="/git/refs"&&method==="POST"){
   present=true;
   if(lost)throw Error("Synthetic lost response");
   return reply({ref,object:{type:"commit",sha:commitSha}},201);
  }
  throw Error("Unexpected initialization request");
 });
 return {calls,fetchImpl,run:overrides=>initializeMonitoringDrill({enabled:true,branch,token:"fixture",fetchImpl,...overrides})};
}
test("initialization manifest uses all seven canonical journal envelopes",()=>{
 const files=initialSharedMonitoringFiles();
 expect(files.map(f=>f.path)).toEqual(["lease","pending","provider","publication","requests","reviews","runs"].map(k=>"source-monitoring-state/"+k+".json"));
 for(const f of files){
  const state=JSON.parse(f.content);
  expect(state).toEqual(newSharedMonitoringState(state.kind));
  expect(state.journal.revision).toBe(0);
 }
});
test("disabled and non-drill initialization cannot access remote state",async()=>{
 const f=fixture();
 expect(await f.run({enabled:false})).toEqual({status:"disabled"});
 await expect(f.run({branch:"ops/calendar-source-monitoring-state"})).rejects.toThrow("Invalid monitoring initialization controls");
 expect(f.fetchImpl).not.toHaveBeenCalled();
});
test("publishes only a verified orphan commit with all journals in one create-only ref",async()=>{
 const f=fixture();expect(await f.run()).toEqual({status:"initialized",branch,commitSha,reconciled:false});
 expect(f.calls.filter(c=>c.method==="POST").map(c=>c.path)).toEqual(["/git/trees","/git/commits","/git/refs"]);
 expect(f.calls.find(c=>c.path==="/git/trees").body).not.toHaveProperty("base_tree");
 expect(f.calls.find(c=>c.path==="/git/commits").body.parents).toEqual([]);
});
test("existing ref and corrupt initial tree stop before ref creation",async()=>{
 const existing=fixture({existing:true});
 await expect(existing.run()).rejects.toThrow("already exists");expect(existing.calls).toHaveLength(1);
 const corrupt=fixture({corrupt:true});
 await expect(corrupt.run()).rejects.toThrow("Unexpected initialization file");
 expect(corrupt.calls.some(c=>c.path==="/git/refs")).toBe(false);
});
test("lost create response is reconciled by exact readback without a repeat write",async()=>{
 const f=fixture({lost:true});expect(await f.run()).toEqual({status:"initialized",branch,commitSha,reconciled:true});
 expect(f.calls.filter(c=>c.path==="/git/refs")).toHaveLength(1);
 const conflict=fixture({lost:true,conflict:true});
 await expect(conflict.run()).rejects.toThrow("Initialization ref unconfirmed or conflicting");
 expect(conflict.calls.filter(c=>c.path==="/git/refs")).toHaveLength(1);
});
