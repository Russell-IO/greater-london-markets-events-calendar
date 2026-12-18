// Conservative robots gate for the exact monitoring product token.
// Unsupported syntax, non-200 responses and ambiguous rules require review.
import {Buffer} from "node:buffer";
export const monitoringProduct="GreaterLondonMarketsEventsCalendar-monitor";
const deny=reason=>({allowed:false,reason});
function normalize(value){
 if(/[^\x21-\x7e]/.test(value)||/%(?![0-9a-f]{2})/i.test(value))throw Error("unsupported encoding");
 return value.replace(/%([0-9a-f]{2})/gi,(_,hex)=>{
  const c=String.fromCharCode(parseInt(hex,16));
  return /[a-z0-9._~-]/i.test(c)?c:"%"+hex.toUpperCase();
 });
}
function match(pattern,target){
 const end=pattern.endsWith("$");
 const raw=end?pattern.slice(0,-1):pattern;
 const parts=raw.split("*");
 // Linear substring matching, no regex backtracking on untrusted rules.
 if(!target.startsWith(parts[0]))return false;
 let offset=parts[0].length;
 for(let i=1;i<parts.length;i++){
  const part=parts[i];
  if(end&&i===parts.length-1)return target.endsWith(part)&&target.length-part.length>=offset;
  const at=target.indexOf(part,offset);
  if(at<0)return false;
  offset=at+part.length;
 }
 return !end||offset===target.length;
}
export function evaluateMonitoringRobots({url,robotsUrl,status,body,contentType}){
 try{
  const target=new URL(url),robots=new URL(robotsUrl);
  if(target.protocol!=="https:"||target.username||target.password||target.hash||robots.href!==target.origin+"/robots.txt")return deny("robots-origin-mismatch");
  if(status!==200||!/^text\/plain(?:\s*;|$)/i.test(contentType??"")||!Buffer.isBuffer(body)||body.length>512000)return deny("robots-unavailable");
  const text=new TextDecoder("utf-8",{fatal:true}).decode(body);
  const groups=[];
  let group=null;
  for(const line of text.split(/\r\n|\n|\r/)){
   const clean=line.split("#")[0].trim();
   if(!clean)continue;
   const colon=clean.indexOf(":");
   if(colon<1)return deny("robots-ambiguous");
   const field=clean.slice(0,colon).trim().toLowerCase(),value=clean.slice(colon+1).trim();
   if(field==="user-agent"){
    if(!/^(?:[a-z_-]+|\*)$/i.test(value))return deny("robots-ambiguous");
    if(!group||group.started){group={agents:[],rules:[],started:false,unsupported:false};groups.push(group);}
    group.agents.push(value.toLowerCase());
   }else if(field==="allow"||field==="disallow"){
    if(!group)return deny("robots-ambiguous");
    group.started=true;
    if(!value)continue;
    if(!value.startsWith("/")||value.length>2048||value.includes("$")&&!value.endsWith("$"))return deny("robots-ambiguous");
    const pattern=normalize(value);
    group.rules.push({pattern,allow:field==="allow",length:pattern.replace(/[*$]/g,"").replace(/%[0-9A-F]{2}/g,"x").length});
   }else if(field!=="sitemap"){
    if(!group)return deny("robots-ambiguous");
    group.started=true;group.unsupported=true;
   }
  }
  const exact=groups.filter(g=>g.agents.includes(monitoringProduct.toLowerCase()));
  const selected=exact.length?exact:groups.filter(g=>g.agents.includes("*"));
  if(selected.some(g=>g.unsupported))return deny("robots-unsupported-directive");
  const path=normalize(target.pathname+target.search);
  const rules=selected.flatMap(g=>g.rules).filter(r=>match(r.pattern,path)).sort((a,b)=>b.length-a.length||Number(b.allow)-Number(a.allow));
  return rules[0]&&!rules[0].allow?deny("robots-disallowed"):{allowed:true,reason:"robots-permitted"};
 }catch{return deny("robots-ambiguous");}
}
