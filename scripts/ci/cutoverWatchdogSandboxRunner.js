const failures=["missed","cancelled","failed","invalid","stalled","notification-unconfirmed","github-unavailable"];
const names=["Calendar Watchdog Sandbox Heartbeat","Calendar Watchdog Sandbox Health"];
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const iso=t=>new Date(t).toISOString();
export function parseChecks(data){
 need(Array.isArray(data?.checks),"Invalid check listing");
 return names.map(name=>{
  const matches=data.checks.filter(c=>c.name===name);
  need(matches.length===1,"Expected exactly one check named "+name);
  const c=matches[0];
  need(typeof c.unique_key==="string"&&/^[a-zA-Z0-9_-]+$/.test(c.unique_key)&&!c.ping_url&&!c.uuid,"Use the read-only project API key");
  need(c.timeout===300&&c.grace===300,"Sandbox period and grace must each be five minutes");
  need(["new","up","grace","down"].includes(c.status),"Sandbox check is paused or invalid");
  const ping=c.last_ping===null?0:Date.parse(c.last_ping);
  need(Number.isFinite(ping),"Invalid check ping timestamp");
  return {key:c.unique_key,status:c.status,ping};
 });
}
export function freshPair(pair,before,after,health){
 return pair.every((c,i)=>c.key===before[i].key&&c.ping>before[i].ping&&c.ping>=after)&&pair[0].status==="up"&&pair[1].status===health;
}
export function assertSingleDown(data,from,to){
 // The provider implementation wraps flips; its published example uses a bare array.
 const flips=Array.isArray(data)?data:data?.flips;
 need(Array.isArray(flips)&&flips.every(f=>f&&[0,1].includes(f.up)&&Number.isFinite(Date.parse(f.timestamp))),"Invalid transition listing");
 const relevant=flips.filter(f=>Date.parse(f.timestamp)>=from&&Date.parse(f.timestamp)<=to);
 need(relevant.length===1&&relevant[0].up===0,"Expected one Down transition during repeated failures");
 return {downTransitions:1,upTransitions:0};
}
export async function runSandbox({read,flips,deploy,clock=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),report,log=()=>{},pollMs=15000,timeoutMs=20*60000}){
 const results=report.results;
 let attempted=false;
 let stage="initial check listing";
 const original=await read();
 need(original[0].key!==original[1].key,"Checks must be distinct");
 const sample=async()=>{
  const pair=await read();
  need(pair.every((c,i)=>c.key===original[i].key),"Sandbox check identity changed");
  return pair;
 };
 const poll=async(predicate,description)=>{
  const deadline=clock()+timeoutMs;
  while(clock()<deadline){
   const pair=await sample();
   if(predicate(pair))return pair;
   await wait(pollMs);
  }
  throw Error("Timed out: "+description);
 };
 const apply=async(scenario,health)=>{
  stage=scenario+": baseline";
  const before=await sample();
  attempted=true;
  stage=scenario+": deployment";
  await deploy(scenario);
  const after=clock();
  stage=scenario+": fresh signals";
  const pair=await poll(p=>freshPair(p,before,after,health),scenario+" fresh signals");
  results.push({scenario,status:"passed",at:iso(clock()),heartbeat:pair[0].status,health:pair[1].status,heartbeatPing:iso(pair[0].ping),healthPing:iso(pair[1].ping)});
  log(scenario+": passed");
  return {pair,after};
 };
 try{
  await apply("observing","up");
  for(const scenario of failures){
   const {pair,after}=await apply(scenario,"down");
   if(scenario==="missed"){
    stage="duplicate-failure: repeated signals";
    const repeated=await poll(p=>freshPair(p,pair,after,"down"),"repeated failure signals");
    report.duplicateFailureRepeatedPing=iso(repeated[1].ping);
    stage="duplicate-failure: transition API request";
    const history=await flips(pair[1].key);
    stage="duplicate-failure: transition validation";
    const count=assertSingleDown(history,after,clock());
    results.push({scenario:"duplicate-failure",status:"passed",at:iso(clock()),...count,healthPing:iso(repeated[1].ping)});
    log("duplicate-failure: passed (status transitions only)");
   }
   await apply("observing","up");
  }
  stage="delivery-unavailable: baseline";
  const before=await sample();
  attempted=true;
  stage="delivery-unavailable: deployment";
  await deploy("delivery-unavailable");
  stage="delivery-unavailable: heartbeat expiry";
  // Allow an in-flight invocation from the previous version to finish.
  await wait(30000);
  const last=await sample();
  need(last.every((c,i)=>c.ping>=before[i].ping),"Unexpected ping history");
  await poll(p=>p.every((c,i)=>c.status==="down"&&c.ping===last[i].ping),"injected delivery outage / heartbeat expiry");
  results.push({scenario:"delivery-unavailable",status:"passed",at:iso(clock()),heartbeat:"down",health:"down",injected:true});
  log("delivery-unavailable: passed (injected 503)");
 }catch{
  report.failure="Scenario failed or evidence unavailable";
  report.failureStage=stage;
  log("Failed stage: "+stage);
 }finally{
  if(attempted){
   try{await apply("observing","up");report.restoration="passed";}
   catch{report.restoration="failed";report.restorationFailureStage=stage;report.failure="Restoration unverified; manually redeploy observing";}
  }
 }
 return report;
}
