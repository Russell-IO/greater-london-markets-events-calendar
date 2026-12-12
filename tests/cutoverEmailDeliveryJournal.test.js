import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createEmailDeliveryJournal} from "../scripts/ci/cutoverEmailDeliveryJournal.js";
const r={key:"calendar-2027:1:succeeded",fingerprint:"a".repeat(64),firstAttemptAt:1000};
const receipt={...r,providerId:"12345678-abcd-4321-abcd-123456789abc"};
function fixture(){
 const files=new Map();let writes=0,lose=false,missing=false;
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/contents/")[1].split("?")[0];
  if(opts.method==="GET")return files.has(path)?{ok:true,json:async()=>files.get(path)}:{status:404};
  writes++;
  const body=JSON.parse(opts.body),b=Buffer.from(body.content,"base64");
  expect(body.branch).toBe("ops/calendar-2027-cutover-state");
  expect(body.sha).toBeUndefined();
  if(missing)return {ok:false,status:404};
  if(files.has(path))return {ok:false,status:422};
  files.set(path,{type:"file",path,encoding:"base64",content:body.content,size:b.length,sha:createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex")});
  if(lose)throw Error("lost");
  return {ok:true,json:async()=>({})};
 };
 return {files,writes:()=>writes,lose:v=>{lose=v;},missing:v=>{missing=v;},journal:()=>createEmailDeliveryJournal({token:"test",fetchImpl,delay:async()=>{}})};
}
test("reservation and receipt persist across instances; duplicate operations perform no write",async()=>{
 const f=fixture();expect(await f.journal().reserve(r)).toEqual(r);expect(await f.journal().reserve({...r,firstAttemptAt:2000})).toEqual(r);expect(await f.journal().accept(receipt)).toEqual(receipt);expect(await f.journal().reserve({...r,firstAttemptAt:3000})).toEqual(receipt);expect(await f.journal().accept(receipt)).toEqual(receipt);expect(f.writes()).toBe(2);
});
test("both writes reconcile a lost acknowledgement without repeating PUT",async()=>{
 const f=fixture();f.lose(true);expect(await f.journal().reserve(r)).toEqual(r);expect(await f.journal().accept(receipt)).toEqual(receipt);expect(f.writes()).toBe(2);
});
test("reject conflicting fingerprint, earlier clock, receipt without reservation or mismatched provider ID",async()=>{
 const f=fixture();await expect(f.journal().accept(receipt)).rejects.toThrow("reservation");await f.journal().reserve(r);await expect(f.journal().reserve({...r,fingerprint:"b".repeat(64)})).rejects.toThrow("Conflicting");await expect(f.journal().reserve({...r,firstAttemptAt:999})).rejects.toThrow("Conflicting");await f.journal().accept(receipt);await expect(f.journal().accept({...receipt,providerId:"22345678-abcd-4321-abcd-123456789abc"})).rejects.toThrow("Conflicting");expect(f.writes()).toBe(2);
});
test("reject malformed input and corrupt storage before sending or writing",async()=>{
 const f=fixture();await expect(f.journal().reserve({...r,to:"owner@example.com"})).rejects.toThrow("Invalid");await f.journal().reserve(r);for(const file of f.files.values())file.sha="bad";await expect(f.journal().reserve(r)).rejects.toThrow("integrity");expect(f.writes()).toBe(1);
});

test("missing state branch blocks reservation without repeating PUT",async()=>{
 const f=fixture();f.missing(true);await expect(f.journal().reserve(r)).rejects.toThrow("write uncertain");expect(f.writes()).toBe(1);
});
test("orphaned acceptance receipt blocks a new reservation",async()=>{
 const f=fixture();await f.journal().reserve(r);await f.journal().accept(receipt);
 const path=[...f.files.keys()].find(p=>p.endsWith("-reservation.json"));f.files.delete(path);
 await expect(f.journal().reserve(r)).rejects.toThrow("Receipt without reservation");expect(f.writes()).toBe(2);
});

test("isolated journal accepts only its exact run key and never the production branch",async()=>{
 const drillBranch="ops/cutover-email-drill-123",key="calendar-2027:delivery-drill:123";
 const fixtureRecord={...r,key};
 const calls=[];
 const fetchImpl=async(url,opts)=>{
  calls.push({url,method:opts.method});
  expect(opts.method).toBe("GET");
  expect(url).toContain(encodeURIComponent(drillBranch));
  throw Error("stop before write");
 };
 const journal=createEmailDeliveryJournal({token:"test",drillBranch,fetchImpl});
 await expect(journal.reserve(r)).rejects.toThrow("outside journal scope");
 await expect(journal.reserve({...fixtureRecord,key:"calendar-2027:delivery-drill:124"})).rejects.toThrow("outside journal scope");
 expect(calls).toHaveLength(0);
 await expect(journal.reserve(fixtureRecord)).rejects.toThrow("transport uncertain");
 expect(calls).toHaveLength(1);
 await expect(fixture().journal().reserve(fixtureRecord)).rejects.toThrow("outside journal scope");
 expect(()=>createEmailDeliveryJournal({token:"test",drillBranch:"main"})).toThrow("Invalid isolated");
});
