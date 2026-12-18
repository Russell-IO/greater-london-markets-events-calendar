// Hosted composition only: no scheduler, credential provisioning or journal
// initialization. The existing publication-aware engine owns all mutation.
import process from "node:process";
import {createHostedMonitoringContext} from "./sourceMonitoringHostedContext.js";
import {createMonitoringPublicationReader} from "./sourceMonitoringPublicationReader.js";
import {executeSharedPublicationMonitoring} from "./sourceMonitoringSharedPublicationExecution.js";
const repository="SachinKainth/greater-london-markets-events-calendar";
const need=(ok,message)=>{if(!ok)throw Error(message);};
const sha=value=>typeof value==="string"&&/^[a-f0-9]{40}$/.test(value);
const positiveId=value=>typeof value==="string"&&/^[1-9][0-9]{0,19}$/.test(value);
const token=value=>typeof value==="string"&&value.length>0&&value.length<=1024&&!/\s/.test(value);
const address=value=>typeof value==="string"&&value.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
function flag(value){
 need(value===undefined||value===""||value==="true"||value==="false","Invalid monitoring activation flag");
 return value==="true";
}
function checkNames(value){
 let checks;
 try{checks=JSON.parse(value);}catch{throw Error("Invalid monitoring required checks");}
 need(Array.isArray(checks)&&checks.length>0&&checks.length<=100&&checks.every(c=>typeof c==="string"&&c.length>0&&c.length<=200&&c.trim()===c&&!/[\r\n]/.test(c))&&new Set(checks).size===checks.length,"Invalid monitoring required checks");
 return checks;
}

export async function runHostedMonitoring({env=process.env,root=process.cwd(),makeContext=createHostedMonitoringContext,makeReader=createMonitoringPublicationReader,execute=executeSharedPublicationMonitoring}={}){
 if(!flag(env.SOURCE_MONITORING_ENABLED))return {status:"disabled"};
 need(env.GITHUB_ACTIONS==="true"&&env.GITHUB_REPOSITORY===repository&&env.GITHUB_REF==="refs/heads/main"&&["schedule","workflow_dispatch"].includes(env.GITHUB_EVENT_NAME)&&sha(env.GITHUB_SHA)&&positiveId(env.GITHUB_RUN_ID)&&positiveId(env.GITHUB_RUN_ATTEMPT),"Untrusted monitoring invocation");
 const readContext=makeContext({root});
 const context=await readContext(env.GITHUB_SHA);
 need(context?.commitSha===env.GITHUB_SHA&&typeof context.config?.enabled==="boolean"&&typeof context.config?.approvedForNetwork==="boolean"&&Array.isArray(context.sourceReviews),"Unconfirmed hosted monitoring context");
 // A disabled or unapproved repository configuration cannot acquire a lease,
 // publish evidence or send mail even when the workflow variable is enabled.
 if(!context.config.enabled||!context.config.approvedForNetwork)return {status:"disabled"};
 const storageToken=env.SOURCE_MONITORING_STORAGE_TOKEN;
 const publicationToken=env.SOURCE_MONITORING_PUBLICATION_TOKEN;
 need(token(storageToken)&&token(publicationToken),"Missing monitoring GitHub credentials");
 const requiredChecks=checkNames(env.SOURCE_MONITORING_REQUIRED_CHECKS_JSON);
 const notificationsEnabled=flag(env.SOURCE_MONITORING_NOTIFICATIONS_ENABLED);
 let email;
 if(notificationsEnabled){
  email={token:env.SOURCE_MONITORING_RESEND_TOKEN,sender:env.SOURCE_MONITORING_EMAIL_FROM,recipient:env.SOURCE_MONITORING_EMAIL_TO};
  need(token(email.token)&&address(email.sender)&&address(email.recipient),"Invalid monitoring email configuration");
 }
 const reader=makeReader({token:publicationToken});
 need(await reader.mainHead()===env.GITHUB_SHA,"Hosted monitoring main head changed");
 const runId="github:"+env.GITHUB_RUN_ID+":"+env.GITHUB_RUN_ATTEMPT;
 const result=await execute({enabled:true,holder:runId,runId,readContext,storage:{token:storageToken},publication:{token:publicationToken,requiredChecks},notificationsEnabled,email});
 need(["finished","published","submitted","pending","held"].includes(result?.status),"Unconfirmed hosted monitoring result");
 // Only a bounded, non-sensitive status crosses the CLI/log boundary.
 return {status:result.status};
}
