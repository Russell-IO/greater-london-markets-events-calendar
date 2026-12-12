import {createVerificationDispatcher} from "../scripts/ci/cutoverVerificationDispatch.js";
const sha="a".repeat(40),repoId=1187438579,api="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const start=Date.parse("2027-01-01T00:00:00Z");
function fixture(mode="valid"){
 let now=start,reads=0,mainReads=0;const calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,method:opts.method,body:opts.body?JSON.parse(opts.body):null});
  const reply=(data,status=200)=>({status,json:async()=>data});
  if(url.endsWith("/branches/main")){mainReads++;return reply({commit:{sha:mode==="main-changed"&&mainReads>1?"b".repeat(40):sha}});}
  if(url.endsWith("/dispatches"))return reply({workflow_run_id:17,run_url:api+"/actions/runs/17"},mode==="old-api"?204:200);
  reads++;
  return reply({id:17,repository:{id:repoId},head_repository:{id:repoId},head_sha:mode==="stale"?"b".repeat(40):sha,head_branch:"main",event:"workflow_dispatch",path:".github/workflows/verify-hosted-staged-calendar.yml",created_at:new Date(start).toISOString(),status:mode==="timeout"||reads===1?"in_progress":"completed",conclusion:mode==="failure"?"failure":"success"});
 };
 return {calls,d:createVerificationDispatcher({token:"test",fetchImpl,clock:()=>now,delay:async ms=>{now+=ms;}})};
}
test("dispatch exact main verification and wait for returned run ID",async()=>{
 const {d,calls}=fixture();
 const ticket=await d.dispatch({kind:"production",workflowSha:sha});
 expect(ticket).toMatchObject({runId:17,workflowSha:sha,notBefore:new Date(start).toISOString()});
 expect(await d.wait(ticket)).toEqual(ticket);
 expect(calls.filter(c=>c.method==="POST")).toEqual([{url:api+"/actions/workflows/verify-hosted-staged-calendar.yml/dispatches",method:"POST",body:{ref:"main",inputs:{strict_production:true}}}]);
});
test.each([["stale","identity mismatch"],["failure","did not succeed"],["timeout","timed out"],["main-changed","Main changed"]])("fail closed on %s",async(mode,message)=>{
 const {d,calls}=fixture(mode),t=await d.dispatch({kind:"production",workflowSha:sha});
 await expect(d.wait(t,{timeoutMs:3000,pollMs:1000})).rejects.toThrow(message);
 expect(calls.filter(c=>c.method==="POST")).toHaveLength(1);
});
test("do not retry uncertain dispatch or use arbitrary preview URL",async()=>{
 const {d,calls}=fixture("old-api");
 await expect(d.dispatch({kind:"production",workflowSha:sha})).rejects.toThrow("HTTP 204");
 await expect(d.dispatch({kind:"preview",workflowSha:sha,preview:{url:"https://example.com/",sha,mode:"enabled"}})).rejects.toThrow();
 expect(calls.filter(c=>c.method==="POST")).toHaveLength(1);
});

test("dispatch boundary uses API whole-second precision",async()=>{
 const {d}=fixture();
 const ticket=await d.dispatch({kind:"production",workflowSha:sha});
 expect(Date.parse(ticket.notBefore)%1000).toBe(0);
});

const requestId="c".repeat(64),actorId=42;
const recovery={kind:"production",workflowSha:sha,notBefore:new Date(start).toISOString(),requestId,actorId};
const run={id:17,actor:{id:actorId},repository:{id:repoId},head_repository:{id:repoId},head_sha:sha,head_branch:"main",event:"workflow_dispatch",path:".github/workflows/verify-hosted-staged-calendar.yml",created_at:new Date(start).toISOString(),display_title:"cutover-verification:"+requestId,status:"completed",conclusion:"success"};
function recoveryFixture(rows=[run],total=rows.length){
 const calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,method:opts.method,body:opts.body?JSON.parse(opts.body):null});
  const reply=data=>({status:200,json:async()=>data});
  if(url.endsWith("/branches/main"))return reply({commit:{sha}});
  if(url.endsWith("/dispatches"))return reply({workflow_run_id:17,run_url:api+"/actions/runs/17"});
  if(url.includes("/runs?"))return reply({total_count:total,workflow_runs:rows});
  return reply(rows[0]);
 };
 return {calls,d:createVerificationDispatcher({token:"test",fetchImpl,clock:()=>start})};
}
test("correlate dispatch and recover the same run with authenticated identity, without additional POST",async()=>{
 const {calls,d}=recoveryFixture();
 const ticket=await d.dispatch({kind:"production",workflowSha:sha,requestId});
 expect(calls.find(c=>c.method==="POST").body.inputs.cutover_request_id).toBe(requestId);
 expect(await d.recover(recovery)).toEqual(ticket);
 expect(await d.wait(ticket)).toEqual(ticket);
 expect(calls.filter(c=>c.method==="POST")).toHaveLength(1);
});
test("missing correlated run does not cause redispatch",async()=>{
 const {calls,d}=recoveryFixture([]);
 expect(await d.recover(recovery)).toBeNull();
 expect(calls.every(c=>c.method==="GET")).toBe(true);
});
test.each([[[run,run],"Ambiguous"],[[{...run,actor:{id:99}}],"identity mismatch"],[[{...run,head_sha:"b".repeat(40)}],"identity mismatch"],[[{...run,created_at:"2026-01-01T00:00:00Z"}],"identity mismatch"]])("reject ambiguous or mismatched recovery %#",async(rows,message)=>{
 await expect(recoveryFixture(rows).d.recover(recovery)).rejects.toThrow(message);
});
test("reject incomplete listing or malformed request identity",async()=>{
 await expect(recoveryFixture([run],2).d.recover(recovery)).rejects.toThrow("Incomplete");
 await expect(recoveryFixture().d.recover({...recovery,requestId:"bad"})).rejects.toThrow("Invalid");
});

test.each([false,true])("bounded exact-run visibility retry without duplicate dispatch (permanently missing=%s)",async missing=>{
 let now=start,reads=0,posts=0;
 const fetchImpl=async(url)=>{
  const reply=(data,status=200)=>({status,json:async()=>data});
  if(url.endsWith("/branches/main"))return reply({commit:{sha}});
  if(url.endsWith("/dispatches")){posts++;return reply({workflow_run_id:17,run_url:api+"/actions/runs/17"});}
  expect(url).toBe(api+"/actions/runs/17");
  reads++;
  if(missing||reads===1)return reply({},404);
  return reply(run);
 };
 const d=createVerificationDispatcher({token:"test",fetchImpl,clock:()=>now,delay:async ms=>{now+=ms;}});
 const ticket=await d.dispatch({kind:"production",workflowSha:sha,requestId});
 const result=d.wait({...ticket,actorId},{timeoutMs:3000,pollMs:1000});
 if(missing)await expect(result).rejects.toThrow("timed out");
 else await expect(result).resolves.toMatchObject({runId:17});
 expect(posts).toBe(1);
 expect(reads).toBe(missing?3:2);
});

test.each([false,true])("queued run metadata must settle before acceptance (completed mismatch=%s)",async mismatch=>{
 let now=start,reads=0,posts=0;
 const fetchImpl=async(url,opts)=>{
  const reply=data=>({status:200,json:async()=>data});
  if(url.endsWith("/dispatches")){
   expect(opts.headers["X-GitHub-Api-Version"]).toBe("2026-03-10");
   posts++;return reply({workflow_run_id:17,run_url:api+"/actions/runs/17"});
  }
  expect(opts.headers["X-GitHub-Api-Version"]).toBe("2022-11-28");
  if(url.endsWith("/branches/main"))return reply({commit:{sha}});
  reads++;
  if(reads===1)return reply({...run,status:"queued",display_title:"Workflow",actor:null,head_repository:null});
  return reply(mismatch?{...run,actor:{id:99}}:run);
 };
 const d=createVerificationDispatcher({token:"test",fetchImpl,clock:()=>now,delay:async ms=>{now+=ms;}});
 const ticket=await d.dispatch({kind:"production",workflowSha:sha,requestId});
 const result=d.wait({...ticket,actorId},{timeoutMs:3000,pollMs:1000});
 if(mismatch)await expect(result).rejects.toThrow("identity mismatch: actor");
 else await expect(result).resolves.toMatchObject({runId:17});
 expect(posts).toBe(1);
 expect(reads).toBe(2);
});
