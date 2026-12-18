/** @jest-environment node */
import {runHostedMonitoring} from "../scripts/evidence/sourceMonitoringHostedEntry.js";
const commit="a".repeat(40);
function fixture(){
 const env={SOURCE_MONITORING_ENABLED:"true",GITHUB_ACTIONS:"true",GITHUB_REPOSITORY:"SachinKainth/greater-london-markets-events-calendar",GITHUB_REF:"refs/heads/main",GITHUB_EVENT_NAME:"schedule",GITHUB_SHA:commit,GITHUB_RUN_ID:"123",GITHUB_RUN_ATTEMPT:"2",SOURCE_MONITORING_STORAGE_TOKEN:"fixture-storage",SOURCE_MONITORING_PUBLICATION_TOKEN:"fixture-publication",SOURCE_MONITORING_REQUIRED_CHECKS_JSON:'["build-test-lint"]'};
 const context={commitSha:commit,config:{enabled:true,approvedForNetwork:true},sourceReviews:[]};
 const readContext=jest.fn(async()=>context);
 const makeContext=jest.fn(()=>readContext),mainHead=jest.fn(async()=>commit),makeReader=jest.fn(()=>({mainHead})),execute=jest.fn(async()=>({status:"submitted",privateDetail:"not for logs"}));
 return {env,context,readContext,mainHead,makeContext,makeReader,execute,run:()=>runHostedMonitoring({env,root:"fixture",makeContext,makeReader,execute})};
}
test("disabled invocation is inert without credentials or a checkout",async()=>{
 const f=fixture();delete f.env.SOURCE_MONITORING_ENABLED;
 expect(await f.run()).toEqual({status:"disabled"});
 expect(f.makeContext).not.toHaveBeenCalled();expect(f.makeReader).not.toHaveBeenCalled();expect(f.execute).not.toHaveBeenCalled();
});
test.each(["enabled","approvedForNetwork"])("repository %s gate prevents all remote activity",async key=>{
 const f=fixture();f.context.config[key]=false;
 delete f.env.SOURCE_MONITORING_STORAGE_TOKEN;
 expect(await f.run()).toEqual({status:"disabled"});
 expect(f.makeReader).not.toHaveBeenCalled();expect(f.execute).not.toHaveBeenCalled();
});
test.each([["GITHUB_REF","refs/heads/feature"],["GITHUB_EVENT_NAME","pull_request"],["GITHUB_REPOSITORY","other/repo"],["GITHUB_RUN_ATTEMPT","0"]])("rejects untrusted invocation %s",async(key,value)=>{
 const f=fixture();f.env[key]=value;
 await expect(f.run()).rejects.toThrow("Untrusted monitoring invocation");
 expect(f.makeContext).not.toHaveBeenCalled();expect(f.execute).not.toHaveBeenCalled();
});
test("composes the existing engine with immutable context and distinct credentials",async()=>{
 const f=fixture();
 expect(await f.run()).toEqual({status:"submitted"});
 expect(f.readContext).toHaveBeenCalledWith(commit);
 expect(f.makeReader).toHaveBeenCalledWith({token:"fixture-publication"});
 expect(f.execute).toHaveBeenCalledWith({enabled:true,holder:"github:123:2",runId:"github:123:2",readContext:f.readContext,storage:{token:"fixture-storage"},publication:{token:"fixture-publication",requiredChecks:["build-test-lint"]},notificationsEnabled:false,email:undefined});
});
test("refuses changed remote main or mismatched checkout before invoking the engine",async()=>{
 const f=fixture();f.mainHead.mockResolvedValueOnce("b".repeat(40));
 await expect(f.run()).rejects.toThrow("Hosted monitoring main head changed");
 f.context.commitSha="b".repeat(40);
 await expect(f.run()).rejects.toThrow("Unconfirmed hosted monitoring context");
 expect(f.execute).not.toHaveBeenCalled();
});
test("requires separately configured email and valid publication policy",async()=>{
 const f=fixture();f.env.SOURCE_MONITORING_REQUIRED_CHECKS_JSON='["same","same"]';
 await expect(f.run()).rejects.toThrow("Invalid monitoring required checks");
 f.env.SOURCE_MONITORING_REQUIRED_CHECKS_JSON='["build-test-lint"]';f.env.SOURCE_MONITORING_NOTIFICATIONS_ENABLED="true";
 await expect(f.run()).rejects.toThrow("Invalid monitoring email configuration");
 expect(f.execute).not.toHaveBeenCalled();
 Object.assign(f.env,{SOURCE_MONITORING_RESEND_TOKEN:"fixture-email",SOURCE_MONITORING_EMAIL_FROM:"sender@example.org",SOURCE_MONITORING_EMAIL_TO:"owner@example.org"});
 await f.run();
 expect(f.execute).toHaveBeenCalledWith(expect.objectContaining({notificationsEnabled:true,email:{token:"fixture-email",sender:"sender@example.org",recipient:"owner@example.org"}}));
});
test("unknown engine outcome fails closed and held status remains explicit",async()=>{
 const f=fixture();f.execute.mockResolvedValueOnce({status:"unknown"}).mockResolvedValueOnce({status:"held"});
 await expect(f.run()).rejects.toThrow("Unconfirmed hosted monitoring result");
 expect(await f.run()).toEqual({status:"held"});
});
