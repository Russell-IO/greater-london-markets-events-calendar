// Derive short-lived exact-source approvals from trusted review records.
// No network, no automatic terms consent, no persisted raw robots body.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {evaluateMonitoringRobots,monitoringProduct} from "./sourceMonitoringRobots.js";
const day=86400000;
const deny=reason=>({allowed:false,reason});
const validTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
const ref=s=>typeof s==="string"&&s.trim().length>0&&s.length<=2048;
export function deriveMonitoringApproval({config,sourceId,url,kind,terms,robots,now}){
 if(!validTime(now)||!["source","robots"].includes(kind))return deny("invalid-review-context");
 const matches=config?.sources?.filter(s=>s.sourceId===sourceId&&s.mode==="scheduled-candidate");
 if(matches?.length!==1)return deny("source-not-selected");
 let original;
 try{original=new URL(sourceId.slice(7));}catch{return deny("invalid-source");}
 const robotsUrl=original.origin+"/robots.txt";
 if(url!==(kind==="source"?sourceId.slice(7):robotsUrl))return deny("review-url-mismatch");
 if(terms?.sourceId!==sourceId||terms.url!==url||terms.kind!==kind||terms.allowed!==true||
    !ref(terms.reviewRef)||!validTime(terms.reviewedAt)||!validTime(terms.expiresAt)||
    terms.reviewedAt>now||terms.expiresAt<=now||terms.expiresAt-terms.reviewedAt>7*day)return deny("terms-not-approved");
 const approval={sourceId,url,kind,termsAllowed:true,robotsAllowed:false,reviewRef:terms.reviewRef,reviewedAt:terms.reviewedAt,expiresAt:terms.expiresAt};
 if(kind==="robots")return {allowed:true,approval};
 if(robots?.sourceId!==sourceId||robots.url!==robotsUrl||!validTime(robots.retrievedAt)||
    robots.retrievedAt>now||now-robots.retrievedAt>=day||robots.kind!=="http"||!Buffer.isBuffer(robots.body))return deny("robots-review-unavailable");
 const digest=createHash("sha256").update(robots.body).digest("hex");
 if(digest!==robots.rawDigest)return deny("robots-digest-mismatch");
 const decision=evaluateMonitoringRobots({url,robotsUrl,status:robots.status,body:robots.body,contentType:robots.contentType});
 if(!decision.allowed)return decision;
 return {allowed:true,approval:{...approval,robotsAllowed:true,reviewedAt:Math.max(terms.reviewedAt,robots.retrievedAt),expiresAt:Math.min(terms.expiresAt,robots.retrievedAt+day)},evidence:{sourceId,url,robotsUrl,retrievedAt:robots.retrievedAt,rawDigest:digest,product:monitoringProduct,termsReviewRef:terms.reviewRef,decision:decision.reason}};
}
