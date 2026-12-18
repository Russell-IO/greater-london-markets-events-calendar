/** @jest-environment node */
import {createMonitoringHealthRunReader} from "../scripts/evidence/sourceMonitoringHealthRunReader.js";
const repo="SachinKainth/greater-london-markets-events-calendar",id=1187438579,headSha="a".repeat(40),now=Date.parse("2026-12-26T08:00:00Z");
const endpoint="/actions/workflows/source-monitoring.yml/runs?branch=main&event=schedule&per_page=20&created="+encodeURIComponent(">="+new Date(now-36*3600000).toISOString());
const jobsPath="/actions/runs/123/attempts/1/jobs?per_page=100";
function fixture(){
 const repository={id,full_name:repo};
 const run={id:123,run_attempt:1,repository,head_repository:repository,head_branch:"main",path:".github/workflows/source-monitoring.yml",event:"schedule",head_sha:headSha,created_at:"2026-12-26T06:18:00Z",status:"completed",conclusion:"success"};
 const step=(name,number)=>({name,number,status:"completed",conclusion:"success"});
 const job={id:456,run_id:123,run_attempt:1,head_sha:headSha,name:"monitor",status:"completed",conclusion:"success",steps:[step("Run protected monitoring operation",4),step("Monitoring result: finished",5)]};
 const list={total_count:1,workflow_runs:[run]},jobs={total_count:1,jobs:[job]};
 const routes=new Map([[endpoint,list],[jobsPath,jobs]]);
 const fetchImpl=jest.fn(async(url,options)=>{
  expect(options.method).toBe("GET");expect(options.redirect).toBe("error");expect(url.startsWith("https://api.github.com/repos/"+repo)).toBe(true);
  const value=routes.get(url.split(repo)[1]);
  return new Response(JSON.stringify(value??{}),{status:value?200:404});
 });
 return {run,job,list,jobs,routes,fetchImpl,read:createMonitoringHealthRunReader({token:"fixture",clock:()=>now,fetchImpl})};
}
test("reads exact scheduled attempt and non-sensitive success marker",async()=>{
 const f=fixture();expect(await f.read()).toEqual([{runId:123,attempt:1,event:"schedule",createdAt:Date.parse(f.run.created_at),status:"completed",conclusion:"success",headSha,monitorJob:{status:"completed",conclusion:"success",result:"finished"}}]);
 expect(f.fetchImpl).toHaveBeenCalledTimes(3);
});
test("successful workflow without verified result is not confirmed",async()=>{
 const f=fixture();f.job.steps.pop();
 expect((await f.read())[0].monitorJob.result).toBeNull();
 f.job.steps.push({name:"Monitoring result: disabled",number:5,status:"completed",conclusion:"success"});
 expect((await f.read())[0].monitorJob.result).toBe("disabled");
});
test("cancelled and in-progress runs need no job lookup",async()=>{
 const f=fixture();f.run.conclusion="cancelled";
 expect((await f.read())[0].monitorJob).toBeNull();
 expect(f.fetchImpl).toHaveBeenCalledTimes(2);
 f.run.status="in_progress";f.run.conclusion=null;
 expect((await f.read())[0].status).toBe("in_progress");
});
test("rejects incomplete histories, fork identity, wrong attempt and duplicate jobs",async()=>{
 const f=fixture();f.list.total_count=2;
 await expect(f.read()).rejects.toThrow("Incomplete");
 f.list.total_count=1;f.run.head_repository={id:1,full_name:"other/repo"};
 await expect(f.read()).rejects.toThrow("identity");
 f.run.head_repository=f.run.repository;f.job.run_attempt=2;
 await expect(f.read()).rejects.toThrow("Incomplete monitoring job");
 f.job.run_attempt=1;f.jobs.jobs.push({...f.job,id:457});f.jobs.total_count=2;
 await expect(f.read()).rejects.toThrow("Ambiguous monitoring job");
});
test("a changing run attempt during collection is rejected",async()=>{
 const f=fixture(),original=f.fetchImpl.getMockImplementation();
 f.fetchImpl.mockImplementation(async(url,opts)=>{
  const response=await original(url,opts);
  if(url.endsWith(jobsPath))f.run.run_attempt=2;
  return response;
 });
 await expect(f.read()).rejects.toThrow("history changed");
});
test("missing workflow evidence is not an empty successful history",async()=>{
 const f=fixture();f.routes.delete(endpoint);
 await expect(f.read()).rejects.toThrow("Incomplete monitoring workflow evidence");
});
