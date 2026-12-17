// Single-hop, bounded HTTPS GET. No scheduler or live configuration.
// Caller supplies trusted DNS answers and a durable exclusive lease; the
// reservation must be persisted before I/O. No redirect is ever followed here.
import {request as httpsRequest} from "node:https";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {setTimeout,clearTimeout} from "node:timers";
import {reserveRequest} from "./sourceMonitoringRequestPolicy.js";

const result=(kind,reason)=>({kind,reason});
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const agentName="GreaterLondonMarketsEventsCalendar-monitor/1.0 (+https://github.com/SachinKainth/greater-london-markets-events-calendar)";

function singleHop(plan,request,timeoutMs){
 return new Promise(resolve=>{
  let settled=false;
  let req;
  let timer;
  function finish(value,abort=false){
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   resolve(value);
   if(abort&&req)req.destroy();
  }
  const options={
   method:"GET",hostname:plan.hostname,port:443,servername:plan.hostname,
   path:new URL(plan.url).pathname+new URL(plan.url).search,
   agent:false,family:4,autoSelectFamily:false,rejectUnauthorized:true,
   headers:{"User-Agent":agentName,"Accept":"text/html, application/json, application/xml, text/plain","Accept-Encoding":"identity"},
   lookup(hostname,opts,callback){
    if(hostname!==plan.hostname){callback(Error("Unexpected DNS lookup"));return;}
    if(opts?.all)callback(null,[{address:plan.pinnedAddress,family:4}]);
    else callback(null,plan.pinnedAddress,4);
   }
  };
  timer=setTimeout(()=>finish(result("timeout","absolute-deadline"),true),timeoutMs);
  try{
   req=request(options,response=>{
    if(settled){response.destroy();return;}
    const status=response.statusCode;
    if(response.socket?.remoteAddress!==plan.pinnedAddress){
     finish(result("network-error","peer-address-mismatch"),true);response.destroy();return;
    }
    response.on("error",()=>finish(result("network-error","response-error"),true));
    response.on("aborted",()=>finish(result("network-error","response-aborted"),true));
    if(!Number.isInteger(status)||status<100||status>599){
     finish(result("invalid-response","invalid-status"),true);response.destroy();return;
    }
    if(status!==200){
     // Do not download error or redirect bodies. Location is ephemeral,
     // not a permission to follow or an evidence URL.
     const location=response.headers?.location;
     finish({kind:"http",status,...(status>=300&&status<400&&status!==304&&typeof location==="string"&&location.length<=2048?{location}:{})},true);
     response.destroy();return;
    }
    const encoding=response.headers?.["content-encoding"];
    const length=response.headers?.["content-length"];
    if((encoding!==undefined&&encoding!=="identity")||
       (length!==undefined&&(typeof length!=="string"||!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>plan.maxResponseBytes))){
     finish(result("invalid-response","unsupported-encoding-or-length"),true);response.destroy();return;
    }
    const chunks=[];
    let total=0;
    response.on("data",chunk=>{
     if(settled)return;
     if(!Buffer.isBuffer(chunk)){
      finish(result("invalid-response","non-byte-chunk"),true);response.destroy();return;
     }
     total+=chunk.length;
     if(total>plan.maxResponseBytes){
      finish(result("invalid-response","response-too-large"),true);response.destroy();return;
     }
     chunks.push(chunk);
    });
    response.on("end",()=>{
     if(settled)return;
     if(response.complete!==true||(length!==undefined&&total!==Number(length))){
      finish(result("invalid-response","incomplete-body"),true);return;
     }
     const body=Buffer.concat(chunks,total);
     finish({kind:"http",status:200,rawDigest:digest(body),body,contentType:typeof response.headers?.["content-type"]==="string"?response.headers["content-type"].slice(0,200):null});
    });
   });
   req.on("error",()=>finish(result("network-error","request-error"),true));
   req.end();
  }catch{
   finish(result("network-error","request-error"),true);
  }
 });
}

// No arbitrary pre-authorized plan is accepted. Recompute policy from the
// caller's context, charge the attempt durably, then check expiry again.
// The lease callback must cover the whole operation, including response I/O.
export async function retrieveMonitoringSource({context,withExclusiveLease,persistReservation,clock=Date.now,request=httpsRequest}){
 if(typeof withExclusiveLease!=="function"||typeof persistReservation!=="function"||typeof clock!=="function"||typeof request!=="function")return result("access-refused","missing-durable-controls");
 return withExclusiveLease(async ledger=>{
  const now=clock();
  const decision=reserveRequest({...context,ledger,now});
  if(!decision.allowed){
   const kind=["request-budget","host-spacing","run-deadline","deferred"].includes(decision.reason)?"budget-deferred":"access-refused";
   return result(kind,decision.reason);
  }
  // Persist before sending; failed writes never authorize a request.
  let saved;
  try{saved=await persistReservation(decision.reservation);}catch{return result("access-refused","reservation-write-failed");}
  if(saved!==true)return result("access-refused","reservation-write-failed");
  const started=clock();
  if(!Number.isSafeInteger(started)||started<now)return result("access-refused","invalid-clock");
  // Recheck policy with the original ledger (the new reservation has already
  // been charged and must not be double-counted). If approvals expired or the
  // run deadline elapsed while persisting, stop and retain the charged attempt.
  const refreshed=reserveRequest({...context,ledger,now:started});
  if(!refreshed.allowed)return result("budget-deferred","reservation-no-longer-valid");
  const remaining=Math.min(decision.request.timeoutMs-(started-now),refreshed.request.timeoutMs);
  if(remaining<=0)return result("budget-deferred","run-deadline");
  return singleHop(decision.request,request,remaining);
 });
}
