// Pure execution authorization. No schedule or state mutation here.
// The reviewed workflow must independently enforce the same exact scope.
const repo="SachinKainth/greater-london-markets-events-calendar";
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function executionConfig(env){
 need(env.GITHUB_REPOSITORY===repo&&env.GITHUB_REPOSITORY_ID==="1187438579"&&env.GITHUB_REF==="refs/heads/main"&&["schedule","workflow_dispatch"].includes(env.GITHUB_EVENT_NAME),"Untrusted execution context");
 need(typeof env.GITHUB_RUN_ID==="string"&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID),"Invalid execution run identity");
 if(env.CUTOVER_ARMED!=="calendar-2027")return {armed:false,runId:env.GITHUB_RUN_ID};
 need(typeof env.GH_TOKEN==="string"&&env.GH_TOKEN.length>0,"Missing dedicated GitHub App token");
 const actorId=Number(env.CUTOVER_APP_ACTOR_ID);
 need(typeof env.CUTOVER_APP_ACTOR_ID==="string"&&/^[1-9][0-9]*$/.test(env.CUTOVER_APP_ACTOR_ID)&&Number.isSafeInteger(actorId),"Missing trusted App bot actor ID");
 return {armed:true,runId:env.GITHUB_RUN_ID,actorId};
}
