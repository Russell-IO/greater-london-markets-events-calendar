// Query the existing year-scoped records without copying facts or inferring cross-year aliases.
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
const directory="docs/research/evidence/2026";
const exactSource=value=>value.startsWith("source:")?value:"source:"+value;
export function indexHistorical2026(batches){
 const sources=new Map(),observations=[],claims=[],decisions=[],linkDecisions=[],linkMismatches=[],linkCounts=[],candidates=[];
 const append=(target,rows,batch)=>target.push(...(rows??[]).map(r=>({...r,origin:{path:batch.path,archive:batch.data.archive}})));
 for(const batch of batches){
  const d=batch.data;
  if(d.year!==2026||d.schemaVersion!==1||!d.archive?.blobSha)throw Error("Invalid 2026 historical batch "+batch.path);
  for(const s of d.sources){
   if(s.id!=="source:"+s.url)throw Error("Invalid historical source "+s.id);
   if(!sources.has(s.id))sources.set(s.id,{id:s.id,url:s.url,records:[]});
   append(sources.get(s.id).records,[s],batch);
  }
  append(observations,d.observations,batch);append(claims,d.claims,batch);append(decisions,d.decisions,batch);
  append(linkDecisions,d.linkAudit?.stableDestinations,batch);append(linkMismatches,d.linkAudit?.mismatches,batch);
  append(linkCounts,d.linkAudit?.counts?.map(r=>({...r,consultation:d.linkAudit.consultation,outcomeLimitations:d.linkAudit.outcomeLimitations})),batch);
  append(candidates,d.candidates,batch);
 }
 for(const rows of [observations,claims,decisions,linkDecisions,linkMismatches,candidates])if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Duplicate 2026 evidence identity");
 const obs=new Map(observations.map(o=>[o.id,o])),claimMap=new Map(claims.map(c=>[c.id,c]));
 for(const o of observations)if(o.sourceId&&!sources.has(o.sourceId))throw Error("Unknown 2026 observation source "+o.id);
 for(const c of claims)if(!c.observationIds.every(id=>obs.get(id)?.eventId===c.eventId))throw Error("Unknown or mismatched 2026 observation "+c.id);
 for(const d of decisions)if(!d.claimIds.every(id=>claimMap.get(id)?.eventId===d.eventId))throw Error("Unknown or mismatched 2026 claim "+d.id);
 for(const id of [...linkDecisions.map(d=>d.sourceId),...candidates.flatMap(c=>c.sourceReferences.map(r=>r.sourceId))])if(!sources.has(id))throw Error("Unknown 2026 link source "+id);
 return {year:2026,sources:[...sources.values()],observations,claims,decisions,linkDecisions,linkMismatches,linkCounts,candidates};
}
export function readHistorical2026(root){
 return indexHistorical2026(readdirSync(join(root,directory)).filter(n=>n.endsWith(".json")).sort().map(n=>({path:directory+"/"+n,data:JSON.parse(readFileSync(join(root,directory,n),"utf8"))})));
}
export function historical2026Event(index,key){
 const byEvent=r=>r.eventId===key;
 const observations=index.observations.filter(byEvent),claims=index.claims.filter(byEvent),decisions=index.decisions.filter(byEvent);
 const linkDecisions=index.linkDecisions.filter(byEvent),linkMismatches=index.linkMismatches.filter(byEvent),linkCounts=index.linkCounts.filter(byEvent);
 const candidates=index.candidates.filter(c=>c.candidateKey===key||c.productionId===key);
 const sourceIds=new Set([...observations.map(o=>o.sourceId),...linkDecisions.map(d=>d.sourceId),...candidates.flatMap(c=>c.sourceReferences.map(r=>r.sourceId))]);
 if(!observations.length&&!claims.length&&!decisions.length&&!linkDecisions.length&&!linkMismatches.length&&!linkCounts.length&&!candidates.length)return null;
 return {year:2026,key,observations,claims,decisions,linkDecisions,linkMismatches,linkCounts,candidates,sources:index.sources.filter(s=>sourceIds.has(s.id)),note:"Historical 2026 scope only; same key in another year does not establish edition equivalence."};
}
export function historical2026Source(index,value){
 const sourceId=exactSource(value),source=index.sources.find(s=>s.id===sourceId);
 if(!source)return null;
 const observations=index.observations.filter(o=>o.sourceId===sourceId),ids=new Set(observations.map(o=>o.id));
 const claims=index.claims.filter(c=>c.observationIds.some(id=>ids.has(id))),claimIds=new Set(claims.map(c=>c.id));
 const decisions=index.decisions.filter(d=>d.claimIds.some(id=>claimIds.has(id)));
 return {year:2026,source,observations,claims,decisions,linkDecisions:index.linkDecisions.filter(d=>d.sourceId===sourceId),candidates:index.candidates.filter(c=>c.sourceReferences.some(r=>r.sourceId===sourceId)),note:"Related decisions may also cite other sources; this does not attribute all their claims to this URL."};
}
