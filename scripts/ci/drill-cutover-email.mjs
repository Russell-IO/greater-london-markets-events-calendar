// Owner-triggered delivery test. Does not initialize state, arm or deploy.
// Both attempts use the same stable idempotency key and exactly the same body.
import process from "node:process";
import {writeFile} from "node:fs/promises";
import {createCutoverEmailTransport} from "./cutoverEmailTransport.js";
const report={schemaVersion:1,scope:"Synthetic email acceptance and idempotency test; inbox confirmation remains manual",status:"failed"};
try{
 const e=process.env;
 if(e.GITHUB_REPOSITORY!=="SachinKainth/greater-london-markets-events-calendar"||e.GITHUB_REF!=="refs/heads/main"||e.GITHUB_EVENT_NAME!=="workflow_dispatch"||e.CUTOVER_ARMED==="calendar-2027"||e.CONFIRM_DELIVERY_TEST!=="send-cutover-test-email"||!/^[1-9][0-9]*$/.test(e.GITHUB_RUN_ID??""))throw Error("Delivery test not authorized");
 const send=createCutoverEmailTransport({endpoint:e.CUTOVER_EMAIL_ENDPOINT,token:e.CUTOVER_EMAIL_TOKEN,recipient:e.CUTOVER_EMAIL_RECIPIENT});
 const key="calendar-2027:delivery-drill:"+e.GITHUB_RUN_ID;
 const email={key,subject:"Calendar 2027 cutover — delivery rehearsal",text:"Synthetic cutover delivery rehearsal. No production change. Two identical requests were planned; please verify exactly one message arrived. Test identity: "+key};
 await send(email);
 await send(email);
 Object.assign(report,{status:"accepted-twice",key,inboxConfirmation:"required",duplicatePrevention:"owner verification required"});
}catch{report.error="Delivery test failed or acceptance uncertain; verify inbox and gateway before repeating";process.exitCode=1;}
console.log(JSON.stringify(report,null,2));
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(report,null,2)+"\n");
