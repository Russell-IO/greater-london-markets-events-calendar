// Read-only lookup of a reviewed provider email identity. An absent record
// is not proof of nonacceptance. No sending, list scanning or retry here.
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const accepted=new Set(["sent","delivered","delivery_delayed","bounced","complained","opened","clicked"]);
export function createMonitoringResendReceiptReader({token,fetchImpl=globalThis.fetch}={}){
 need(typeof token==="string"&&token.length>0&&token.length<=1024&&!/\s/.test(token)&&typeof fetchImpl==="function","Invalid provider lookup configuration");
 return async function read({providerId,body,firstAttemptAt,latestAt}){
  need(uuid(providerId)&&typeof body==="string"&&Number.isSafeInteger(firstAttemptAt)&&Number.isSafeInteger(latestAt)&&latestAt>=firstAttemptAt,"Invalid provider receipt lookup");
  const expected=JSON.parse(body);
  const response=await fetchImpl("https://api.resend.com/emails/"+providerId,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
  try{
   need(response.status===200,"Provider acceptance lookup unconfirmed");
   const stream=response.body?.getReader();need(stream,"Missing provider lookup response");
   let size=0;const chunks=[];
   let record;
   try{
    for(;;){const {done,value}=await stream.read();if(done)break;size+=value.byteLength;need(size<=128*1024,"Provider lookup response exceeds limit");chunks.push(Buffer.from(value));}
    record=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
   }finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
   const created=typeof record.created_at==="string"?Date.parse(record.created_at):NaN;
   // Conservative exact payload match. Provider-side normalization, missing
   // timestamps or unknown event types require human review, never resend.
   need(record.object==="email"&&record.id===providerId&&record.from===expected.from&&JSON.stringify(record.to)===JSON.stringify(expected.to)&&record.subject===expected.subject&&record.text===expected.text&&(record.html===null||record.html==="")&&[record.cc,record.bcc,record.reply_to].every(v=>v===null||Array.isArray(v)&&v.length===0)&&record.scheduled_at===null&&accepted.has(record.last_event)&&Number.isSafeInteger(created)&&created>=firstAttemptAt&&created<=latestAt&&created-firstAttemptAt<23*3600000,"Provider acceptance evidence mismatch");
   return {providerId,createdAt:created,payloadProof:createHash("sha256").update(JSON.stringify({providerId,createdAt:created,body})).digest("hex")};
  }finally{if(response.body&&!response.body.locked)await response.body.cancel().catch(()=>{});}
 };
}
