// Bounded IPv4 DNS lookup, only after access/budget preflight. One resolver
// per lookup, no fallback and no automatic retries. HTTP still requires a
// fresh policy decision, durable reservation and pinned TLS connection.
import {Resolver} from "node:dns/promises";
import {setTimeout,clearTimeout} from "node:timers";
import {preflightMonitoringRequest,publicIPv4} from "./sourceMonitoringRequestPolicy.js";
const fail=reason=>({allowed:false,reason});

export async function resolveMonitoringAddresses({context,ledger,clock=Date.now,createResolver=()=>new Resolver({tries:1,timeout:5000})}){
 if(!Array.isArray(ledger)||typeof clock!=="function"||typeof createResolver!=="function")return fail("invalid-context");
 const started=clock();
 const preflight=preflightMonitoringRequest({...context,ledger,now:started});
 if(!preflight.allowed)return fail(preflight.reason);
 const deadline=Math.min(5000,preflight.request.timeoutMs);
 let resolver,timer;
 try{
  resolver=createResolver();
  const timeout=new Promise(resolve=>{
   timer=setTimeout(()=>{
    resolve(fail("dns-timeout"));
    try{resolver.cancel();}catch{/* late results remain unusable */}
   },deadline);
  });
  const lookup=Promise.resolve().then(()=>resolver.resolve4(preflight.request.hostname)).then(addresses=>({allowed:true,addresses}),()=>fail("dns-failure"));
  const result=await Promise.race([lookup,timeout]);
  if(!result.allowed)return result;
  if(!Array.isArray(result.addresses)||!result.addresses.length||result.addresses.length>64||!result.addresses.every(publicIPv4))return fail("unsafe-dns");
  const finished=clock();
  if(!Number.isSafeInteger(finished)||finished<started||finished-started>=deadline)return fail("dns-timeout");
  const current=preflightMonitoringRequest({...context,ledger,now:finished});
  if(!current.allowed)return fail(current.reason);
  return {allowed:true,addresses:[...new Set(result.addresses)]};
 }catch{return fail("dns-failure");}
 finally{clearTimeout(timer);}
}
