/** @jest-environment node */
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {inspectMonitoringOperator} from "../scripts/evidence/sourceMonitoringOperatorInspection.js";
import {initialSharedMonitoringFiles,MONITORING_STATE_BRANCH} from "../scripts/evidence/sourceMonitoringSharedStore.js";
const root="https://api.github.com/repos/SachinKainth/greater-london-markets-events-calendar";
const token="read-only-fixture",env={SOURCE_MONITORING_OPERATOR_READ_TOKEN:token,SOURCE_MONITORING_OPERATOR_TARGET:"production"};
function fixture(branch=MONITORING_STATE_BRANCH){
 const files=new Map(initialSharedMonitoringFiles().map(f=>{
  const bytes=Buffer.from(f.content);
  return [root+"/contents/"+f.path+"?ref="+encodeURIComponent(branch),{type:"file",path:f.path,encoding:"base64",content:bytes.toString("base64"),size:bytes.length,sha:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")}];
 }));
 const fetchImpl=jest.fn(async(url,options)=>{
  expect(options.method).toBe("GET");expect(options.redirect).toBe("error");expect(options.body).toBeUndefined();expect(options.headers.Authorization).toBe("Bearer "+token);
  return new Response(JSON.stringify(files.get(url)??{}),{status:files.has(url)?200:404});
 });
 return {files,fetchImpl};
}
test("explicit production status reads only seven journals twice, without authority to recover",async()=>{
 const f=fixture(),result=await inspectMonitoringOperator({env,fetchImpl:f.fetchImpl});
 expect(result).toMatchObject({mode:"status",target:"production",githubReads:14,report:{status:"no-observed-blocker",recoveryAuthorized:false},recoveryAuthorized:false});
 expect(JSON.stringify(result)).not.toContain(token);
 expect(f.fetchImpl).toHaveBeenCalledTimes(14);
});
test("isolated drill never falls back to production",async()=>{
 const target="ops/source-monitoring-storage-drill-123-1",f=fixture(target);
 expect(await inspectMonitoringOperator({env:{...env,SOURCE_MONITORING_OPERATOR_TARGET:target},fetchImpl:f.fetchImpl})).toMatchObject({target,githubReads:14});
 expect(f.fetchImpl.mock.calls.every(([url])=>url.endsWith(encodeURIComponent(target)))).toBe(true);
});
test("unknown mode, implicit target and missing read credential are rejected before network access",async()=>{
 const f=fixture();
 await expect(inspectMonitoringOperator({mode:"apply",env,fetchImpl:f.fetchImpl})).rejects.toThrow("Unknown operator inspection mode");
 await expect(inspectMonitoringOperator({env:{SOURCE_MONITORING_OPERATOR_READ_TOKEN:token},fetchImpl:f.fetchImpl})).rejects.toThrow("Explicit operator target");
 await expect(inspectMonitoringOperator({env:{SOURCE_MONITORING_OPERATOR_TARGET:"production"},fetchImpl:f.fetchImpl})).rejects.toThrow("Missing operator read credential");
 expect(f.fetchImpl).not.toHaveBeenCalled();
});
test("unavailable state and absent held worker are not recovery authority",async()=>{
 const f=fixture();
 await expect(inspectMonitoringOperator({mode:"worker",env,fetchImpl:f.fetchImpl})).rejects.toThrow("No held monitoring lease");
 f.files.clear();
 await expect(inspectMonitoringOperator({env,fetchImpl:f.fetchImpl})).rejects.toThrow();
});
test("proposal inspection requires explicitly reviewed check names",async()=>{
 const f=fixture();
 for(const mode of ["pending-rebase","abandoned","lost-submission"]){
  await expect(inspectMonitoringOperator({mode,env,fetchImpl:f.fetchImpl})).rejects.toThrow("Missing reviewed required checks");
 }
 expect(f.fetchImpl).not.toHaveBeenCalled();
});
