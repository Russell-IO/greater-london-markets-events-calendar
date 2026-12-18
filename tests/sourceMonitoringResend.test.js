/** @jest-environment node */
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {createMonitoringResendTransport} from "../scripts/evidence/sourceMonitoringResend.js";
import {initializeMonitoringProviderJournal,createMonitoringProviderJournal} from "../scripts/evidence/sourceMonitoringProviderJournal.js";
const payload={key:"source-monitoring:"+"a".repeat(64),subject:"Calendar review",text:"Review canonical evidence"};
const message={...payload,payloadDigest:createHash("sha256").update(JSON.stringify(payload)).digest("hex")};
const providerId="12345678-abcd-4321-abcd-123456789abc";
let dir,path,now,fetchImpl,options;
beforeEach(async()=>{
 dir=await mkdtemp(join(tmpdir(),"monitor-resend-"));path=join(dir,"provider.json");await initializeMonitoringProviderJournal(path);
 now=1000;fetchImpl=jest.fn(async()=>new Response(JSON.stringify({id:providerId}),{status:200}));
 options={enabled:true,token:"synthetic-token",sender:"sender@example.org",recipient:"owner@example.org",journal:createMonitoringProviderJournal(path),fetchImpl,clock:()=>now};
});
afterEach(async()=>rm(dir,{recursive:true,force:true}));
const send=(changes={})=>createMonitoringResendTransport({...options,...changes})(message);
test("confirmed provider receipt persists and suppresses repeat POST across restart",async()=>{
 expect(await send()).toEqual({key:message.key,payloadDigest:message.payloadDigest,status:"accepted"});
 const [url,req]=fetchImpl.mock.calls[0];
 expect(url).toBe("https://api.resend.com/emails");
 expect(req.redirect).toBe("error");
 expect(req.headers["Idempotency-Key"]).toBe(message.key);
 expect(JSON.parse(req.body)).toEqual({from:options.sender,to:[options.recipient],subject:message.subject,text:message.text});
 now+=48*3600000;
 expect(await send({journal:createMonitoringProviderJournal(path)})).toMatchObject({status:"accepted"});
 expect(fetchImpl).toHaveBeenCalledTimes(1);
 const stored=await readFile(path,"utf8");
 expect(stored).toContain(providerId);
 for(const secret of [options.token,options.sender,options.recipient,message.text])expect(stored).not.toContain(secret);
});
test("wrong payload, disabled transport or changed destination cannot POST",async()=>{
 expect(()=>createMonitoringResendTransport({...options,enabled:false})).toThrow("disabled");
 await expect(createMonitoringResendTransport(options)({...message,text:"changed"})).rejects.toThrow("digest");
 await send();
 await expect(send({recipient:"another@example.org"})).rejects.toThrow("Conflicting");
 await expect(send({token:"another-token"})).rejects.toThrow("Conflicting");
 expect(fetchImpl).toHaveBeenCalledTimes(1);
});
test.each([429,409,503])("HTTP %i remains uncertain",async status=>{
 fetchImpl.mockImplementation(async()=>new Response("error",{status}));
 await expect(send()).rejects.toThrow("uncertain");
 expect(await readFile(path,"utf8")).not.toContain("providerId");
});
test("oversized, malformed and lost receipts remain uncertain; elapsed window blocks repeat POST",async()=>{
 fetchImpl.mockImplementationOnce(async()=>new Response("x".repeat(4097),{status:200}));
 await expect(send()).rejects.toThrow("uncertain");
 fetchImpl.mockImplementationOnce(async()=>{throw Error("private error");});
 await expect(send()).rejects.toThrow("uncertain");
 now+=23*3600000;
 await expect(send()).rejects.toThrow("window expired");
 expect(fetchImpl).toHaveBeenCalledTimes(2);
});
test("lost acknowledgement cannot count as accepted until durable receipt recovered",async()=>{
 const journal=options.journal;
 await expect(send({journal:{reserve:journal.reserve,accept:async r=>{await journal.accept(r);throw Error("lost");}}})).rejects.toThrow("uncertain");
 expect(await send({journal:createMonitoringProviderJournal(path)})).toMatchObject({status:"accepted"});
 expect(fetchImpl).toHaveBeenCalledTimes(1);
});
test("missing or unconfirmed reservation never sends",async()=>{
 await expect(send({journal:createMonitoringProviderJournal(join(dir,"missing.json"))})).rejects.toThrow();
 expect(fetchImpl).not.toHaveBeenCalled();
});
