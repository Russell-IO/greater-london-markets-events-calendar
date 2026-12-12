// Explicit owner-configured email gateway contract, not a selected provider.
// Gateway must persist idempotency keys across restarts and retain them for
// the full release lifetime. An HTTP success alone is not an acceptance.
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function createCutoverEmailTransport({endpoint,token,recipient,fetchImpl=globalThis.fetch}){
 let url;
 try{url=new URL(endpoint);}catch{throw Error("Missing or invalid email gateway URL");}
 need(url.protocol==="https:"&&!url.username&&!url.password&&!url.hash&&!url.search,"Invalid email gateway URL");
 need(typeof token==="string"&&token.length>0&&!/[\r\n]/.test(token),"Missing email gateway credential");
 need(typeof recipient==="string"&&recipient.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient),"Missing or invalid owner email");
 return async function send({key,subject,text}){
  need(typeof key==="string"&&/^calendar-2027:[a-zA-Z0-9:-]{1,180}$/.test(key)&&typeof subject==="string"&&subject.length>0&&subject.length<=200&&!/[\r\n]/.test(subject)&&typeof text==="string"&&text.length>0&&text.length<=20000,"Invalid cutover email");
  let res;
  try{res=await fetchImpl(url.href,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":key},body:JSON.stringify({key,to:recipient,subject,text})});}
  catch{throw Error("Email gateway transport uncertain");}
  need(res.ok,"Email gateway HTTP "+res.status);
  let receipt;
  try{receipt=await res.json();}catch{throw Error("Invalid email gateway acknowledgement");}
  need(receipt?.accepted===true&&receipt.key===key,"Email acceptance not confirmed");
  return {accepted:true,key};
 };
}
