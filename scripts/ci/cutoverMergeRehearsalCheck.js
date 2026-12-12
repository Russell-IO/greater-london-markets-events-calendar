// Additional check only for the isolated protected rehearsal base.
// A harmless deliberately invalid marker makes the real build-test-lint
// job fail deterministically; the production main workflow is unaffected.
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
export function rehearsalCheckIdentity({baseRef,headRef,baseSha,headSha}){
 const match=typeof headRef==="string"&&headRef.match(/^ops\/cutover-merge-drill-([1-9][0-9]*-[1-9][0-9]*)-candidate$/);
 need(baseRef==="ops/cutover-merge-rehearsal"&&match&&typeof baseSha==="string"&&/^[a-f0-9]{40}$/.test(baseSha)&&typeof headSha==="string"&&/^[a-f0-9]{40}$/.test(headSha)&&baseSha!==headSha,"Invalid synthetic check context");
 return {path:".cutover-merge-drill-"+match[1]+".txt",marker:"Synthetic cutover merge rehearsal "+match[1]+"\n"};
}
export function assertRehearsalMarker(identity,diff,content){
 need(diff==="A\t"+identity.path+"\n","Rehearsal must add exactly its synthetic marker");
 need(content===identity.marker,"Synthetic marker rejected");
}
