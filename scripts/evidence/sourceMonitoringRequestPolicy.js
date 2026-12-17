// Pure preflight and budget policy. No sockets, DNS queries, or network I/O.
// Caller must hold a durable exclusive lease from reservation through response,
// persist each reservation BEFORE any request, and pin the approved address.
import {isIP} from "node:net";
import {pilotDisposition} from "./sourceMonitoringDetector.js";

const dayMs=86400000;
const int=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const fail=reason=>({allowed:false,reason});
const maxima={
 maxScheduledSources:4,maxRequestsPerRun:12,maxRequestsPerRolling24Hours:12,
 maxRequestsPerHostPerRolling24Hours:3,maxConcurrentRequests:1,
 minHostSpacingSeconds:10,timeoutSeconds:20,maxResponseBytes:2097152,maxRedirects:2,maxRunMinutes:10
};
export function validBudget(b){
 return b&&Object.entries(maxima).every(([k,v])=>k==="minHostSpacingSeconds"?int(b[k],v,600):int(b[k],1,v))&&b.maxConcurrentRequests===1;
}

// Conservative IPv4-only pilot. Unsupported IPv6, special-use and private
// ranges fail closed. No fallback to an unvalidated resolver/address.
export function publicIPv4(address){
 if(typeof address!=="string"||isIP(address)!==4)return false;
 const [a,b,c]=address.split(".").map(Number);
 return a>0&&a<224&&a!==10&&a!==127&&
  !(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&
  !(a===172&&b>=16&&b<=31)&&
  !(a===192&&(b===168||(b===0&&(c===0||c===2))||(b===88&&c===99)))&&
  !(a===198&&(b===18||b===19||(b===51&&c===100)))&&
  !(a===203&&b===0&&c===113);
}

function safeUrl(value){
 if(typeof value!=="string"||value.length>2048)return null;
 // Reject ASCII controls, space, DEL and backslash before URL normalization.
 for(const char of value){
  const point=char.codePointAt(0);
  if(point<=32||point===127||point===92)return null;
 }
 try{
  const u=new URL(value);
  // No literal IP, unusual port, username, fragment, alternate scheme,
  // trailing-dot hostname, or single-label/local destination.
  if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||
     u.hostname.endsWith(".")||!u.hostname.includes(".")||isIP(u.hostname)||
     u.hostname.includes(":")||u.hostname.endsWith(".localhost")||
     u.hostname.endsWith(".local")||u.hostname.endsWith(".internal"))return null;
  return u;
 }catch{return null;}
}

export function preflightMonitoringRequest({config,sourceId,url,kind,redirectDepth=0,approvals=[],ledger=[],runId,runStartedAt,now}){
 const b=config?.budget;
 if(!validBudget(b)||!Array.isArray(config?.sources)||!int(now,0,8640000000000000)||
    !int(runStartedAt,0,now)||typeof runId!=="string"||!runId.trim()||
    !Array.isArray(ledger)||!Array.isArray(approvals))return fail("invalid-context");
 const asOf=new Date(now).toISOString().slice(0,10);
 const disposition=pilotDisposition(config,sourceId,asOf);
 if(disposition!=="candidate-requires-access-check")return fail(disposition);
 const scheduled=config.sources.filter(s=>s.mode==="scheduled-candidate");
 if(scheduled.length>b.maxScheduledSources)return fail("source-limit");
 if(now-runStartedAt>=b.maxRunMinutes*60000)return fail("run-deadline");
 if(!["source","redirect","robots"].includes(kind)||!int(redirectDepth,0,b.maxRedirects)||
    (kind==="source"&&redirectDepth!==0)||(kind==="redirect"&&redirectDepth===0))return fail("invalid-request-kind");
 const parsed=safeUrl(url),original=safeUrl(sourceId.slice(7));
 if(!parsed||!original)return fail("unsafe-url");
 if(kind==="source"&&url!==sourceId.slice(7))return fail("source-url-mismatch");
 if(kind==="robots"&&(parsed.origin!==original.origin||parsed.pathname!=="/robots.txt"||parsed.search||redirectDepth!==0))return fail("invalid-robots-url");
 // Exact source-bound approval, even for redirect destinations. The robot
 // rules check itself needs a separately authorized robots URL and terms
 // approval; a source/redirect needs a current affirmative robots review.
 const matches=approvals.filter(a=>a.sourceId===sourceId&&a.url===url&&a.kind===kind);
 if(matches.length!==1)return fail("access-not-approved");
 const a=matches[0];
 if(a.termsAllowed!==true||(kind!=="robots"&&a.robotsAllowed!==true)||
    typeof a.reviewRef!=="string"||!a.reviewRef.trim()||
    !int(a.reviewedAt,0,now)||!int(a.expiresAt,now+1,Number.MAX_SAFE_INTEGER)||
    a.expiresAt-a.reviewedAt>7*dayMs)return fail("access-not-approved");
 if(!ledger.every(x=>x&&typeof x.runId==="string"&&typeof x.hostname==="string"&&
    int(x.at,0,now)&&typeof x.reservationId==="string"))return fail("invalid-ledger");
 if(new Set(ledger.map(x=>x.reservationId)).size!==ledger.length)return fail("invalid-ledger");
 const rolling=ledger.filter(x=>now-x.at<dayMs);
 const sameHost=rolling.filter(x=>x.hostname===parsed.hostname);
 if(ledger.filter(x=>x.runId===runId).length>=b.maxRequestsPerRun||
    rolling.length>=b.maxRequestsPerRolling24Hours||
    sameHost.length>=b.maxRequestsPerHostPerRolling24Hours)return fail("request-budget");
 if(sameHost.some(x=>now-x.at<b.minHostSpacingSeconds*1000))return fail("host-spacing");
 const reservation={reservationId:runId+":"+ledger.filter(x=>x.runId===runId).length,runId,at:now,hostname:parsed.hostname,sourceId,kind};
 if(ledger.some(x=>x.reservationId===reservation.reservationId))return fail("invalid-ledger");
 return {allowed:true,reservation,request:{url,hostname:parsed.hostname,method:"GET",timeoutMs:Math.min(b.timeoutSeconds*1000,b.maxRunMinutes*60000-(now-runStartedAt)),maxResponseBytes:b.maxResponseBytes,followRedirects:false}};
}

export function reserveRequest(context){
 const decision=preflightMonitoringRequest(context);
 if(!decision.allowed)return decision;
 const addresses=context.addresses;
 // No DNS result may authorize a request if any returned A record is unsafe.
 if(!Array.isArray(addresses)||!addresses.length||addresses.length>64||!addresses.every(publicIPv4))return fail("unsafe-dns");
 return {...decision,request:{...decision.request,pinnedAddress:addresses[0]}};
}
