import {createDirectResendTransport,RESEND_RETRY_MS} from "../scripts/ci/cutoverDirectResend.js";
const id="12345678-abcd-4321-abcd-123456789abc",email={key:"calendar-2027:1:succeeded",subject:"Done",text:"Verified"};
function fixture(){
 let now=1000,record,posts=0,lose=false,reject=false,receiptLost=false;
 const journal={reserve:async r=>record??(record={...r}),accept:async r=>{record={...r};if(receiptLost)throw Error("lost receipt acknowledgement");return record;}};
 const fetchImpl=async(url,opts)=>{
  expect(url).toBe("https://api.resend.com/emails");
  expect(opts.headers["Idempotency-Key"]).toBe(email.key);
  expect(JSON.parse(opts.body)).toEqual({from:"sender@example.com",to:["owner@example.com"],subject:"Done",text:"Verified"});
  posts++;
  if(lose)throw Error("lost");
  return {ok:!reject,status:reject?503:200,json:async()=>({id})};
 };
 const options={token:"test-token",sender:"sender@example.com",recipient:"owner@example.com",journal,fetchImpl,clock:()=>now};
 return {options,send:()=>createDirectResendTransport(options)(email),advance:ms=>{now+=ms;},lost:v=>{lose=v;},reject:v=>{reject=v;},receiptLost:v=>{receiptLost=v;},posts:()=>posts,record:()=>record};
}
test("durable acceptance suppresses duplicates after restart and provider expiry",async()=>{
 const f=fixture();await expect(f.send()).resolves.toEqual({accepted:true,key:email.key});f.advance(2*RESEND_RETRY_MS);await expect(f.send()).resolves.toMatchObject({accepted:true});expect(f.posts()).toBe(1);
});
test("lost response retries with original key and immutable reservation",async()=>{
 const f=fixture();f.lost(true);await expect(f.send()).rejects.toThrow("uncertain");const first=f.record().firstAttemptAt;f.advance(100);f.lost(false);await expect(f.send()).resolves.toMatchObject({accepted:true});expect(f.record().firstAttemptAt).toBe(first);expect(f.posts()).toBe(2);
});
test("expired uncertain request cannot send again",async()=>{
 const f=fixture();f.lost(true);await expect(f.send()).rejects.toThrow();f.advance(RESEND_RETRY_MS);f.lost(false);await expect(f.send()).rejects.toThrow("retry window expired");expect(f.posts()).toBe(1);
});
test("provider rejection remains unconfirmed",async()=>{
 const f=fixture();f.reject(true);await expect(f.send()).rejects.toThrow("503");expect(f.record().providerId).toBeUndefined();f.reject(false);await expect(f.send()).resolves.toMatchObject({accepted:true});
});
test("lost receipt acknowledgement reconciles on restart without another POST",async()=>{
 const f=fixture();f.receiptLost(true);await expect(f.send()).rejects.toThrow();await expect(f.send()).resolves.toMatchObject({accepted:true});expect(f.posts()).toBe(1);
});
test("changed sender, recipient, credential or payload conflicts with reserved fingerprint",async()=>{
 const f=fixture();await f.send();for(const change of [{sender:"other@example.com"},{recipient:"other@example.com"},{token:"different"}])await expect(createDirectResendTransport({...f.options,...change})(email)).rejects.toThrow("Conflicting");await expect(createDirectResendTransport(f.options)({...email,text:"changed"})).rejects.toThrow("Conflicting");expect(f.posts()).toBe(1);
});
