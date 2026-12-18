// Publication-aware orchestration under one caller-owned distributed lease.
// Retrieval writes only to the pending adapter; notification reads canonical
// evidence only after the publication gate confirms no unresolved work.
export async function executeMonitoringPublicationLifecycle({controls,assertOwned,run,notify}){
 const need=(ok,message)=>{if(!ok)throw Error(message);};
 need(typeof controls?.advance==="function"&&typeof controls.reader?.mainHead==="function"&&typeof controls.makeAdapter==="function"&&[assertOwned,run,notify].every(f=>typeof f==="function"),"Missing publication lifecycle controls");
 await assertOwned();
 const initial=await controls.advance();
 await assertOwned();
 if(initial.status==="published"){
  const delivery=await notify();await assertOwned();
  return {status:"published",publication:initial.publication,delivery};
 }
 if(initial.status!=="ready"){
  need(["submitted","pending","held"].includes(initial.status),"Unknown publication gate status");
  return initial;
 }
 const baseCommit=await controls.reader.mainHead();
 const adapter=controls.makeAdapter(baseCommit);
 await assertOwned();
 const result=await run({baseCommit,readPending:adapter.read,appendPending:adapter.append});
 await assertOwned();
 need(result?.status==="finished","Monitoring run not confirmed");
 const final=await controls.advance();
 await assertOwned();
 if(final.status==="ready"||final.status==="published"){
  const delivery=await notify();await assertOwned();
  return {status:final.status==="ready"?"finished":"published",run:result,delivery};
 }
 need(["submitted","pending","held"].includes(final.status),"Unknown publication gate status");
 return {status:final.status,run:result,publication:final};
}
