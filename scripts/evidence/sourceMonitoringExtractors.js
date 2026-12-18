// Read-only HTML parsers for exact pilot sources. parse5 constructs an
// inert tree; no script, external resource, DOM event, or network execution.
import {parse} from "parse5";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {TextDecoder} from "node:util";

const sourceId="source:https://boroughmarket.org.uk/events/bank-holiday-opening-times/";
const version="borough-festive-v1";
const actonId="source:https://www.actonmarket.co.uk/market-closures-and-bad-weather";
const actonVersion="acton-standing-closure-v1";
const ruislipId="source:https://duckpondmarket.com/events?category=Ruislip";
const ruislipVersion="ruislip-multi-year-listing-v1";
const westminsterId="source:https://www.westminster.gov.uk/licensing/markets-and-street-trading/street-trading-compliance";
const westminsterVersion="westminster-compliance-v1";
const normalize=value=>value.normalize("NFC").replace(/\s+/gu," ").trim();
const skipped=new Set(["script","style","noscript","template","nav","footer","header","aside","form","svg"]);
const blocks=new Set(["address","article","blockquote","div","h1","h2","h3","h4","h5","h6","li","main","ol","p","section","table","td","th","tr","ul","br","hr"]);
const partial=(reason,adapterVersion=version)=>({quality:"partial",version:adapterVersion,reason,years:[],facts:[]});

function contentRows(html,{separators=false,links=false}={}){
 const root=parse(html);
 const rows=[];
 let pending="";
 let heading="";
 let references=[];
 function flush(){
  const text=normalize(pending);
  if(text)rows.push({heading,text,...(links?{references:[...references]}:{})});
  pending="";references=[];
 }
 let visited=0;
 function visit(node,depth=0){
  if(depth>100||++visited>50000)throw Error("HTML traversal limit");
  const name=node.tagName;
  if(skipped.has(name)||(node.attrs??[]).some(a=>a.name==="hidden"||(a.name==="aria-hidden"&&a.value==="true")))return;
  if(node.nodeName==="#text"){pending+=node.value;return;}
  if(separators&&name==="hr"){flush();rows.push({heading:"separator",text:""});return;}
  const block=blocks.has(name);
  if(block)flush();
  const before=heading;
  if(/^h[1-6]$/.test(name??""))heading=name;
  if(links&&name==="a")references.push((node.attrs??[]).find(a=>a.name==="href")?.value??"");
  for(const child of node.childNodes??[])visit(child,depth+1);
  if(block)flush();
  heading=before;
 }
 visit(root);flush();
 return rows;
}

function extractBorough(body){
 let html;
 try{html=new TextDecoder("utf-8",{fatal:true}).decode(body);}catch{return partial("invalid-utf8");}
 let rows;
 try{rows=contentRows(html);}catch{return partial("html-traversal-failed");}
 const headings=rows.map((row,index)=>({row,index})).filter(({row})=>row.heading==="h1"&&/^(?:festive|bank holiday) opening times \d{4}$/i.test(row.text));
 if(headings.length!==1)return partial("programme-heading-not-unique");
 const {row,index}=headings[0];
 const headingYear=Number(row.text.slice(-4));
 if(headingYear<1900||headingYear>9998)return partial("invalid-programme-year");
 const boundary=rows.findIndex((r,i)=>i>index&&r.heading==="h2"&&/^explore the market$/i.test(r.text));
 if(boundary<0)return partial("programme-boundary-not-found");
 const programme=rows.slice(index+1,boundary);
 if(programme.length<4||programme.length>100||programme.some(r=>r.heading||r.text.length>4000))return partial("unexpected-programme-structure");
 // Require recognizable section markers and explicit cross-year January
 // notice before treating this layout as complete. Other layouts are leads.
 const marker=programme.findIndex(r=>/^the following exceptions apply:?\s*$/i.test(r.text));
 if(marker<1)return partial("exceptions-marker-not-found");
 const exceptions=programme.slice(marker+1);
 const january=exceptions.filter(r=>/\b(?:january|new year[’']?s day)\b/i.test(r.text)&&/\b\d{4}\b/.test(r.text));
 const december=exceptions.filter(r=>/\b\d{1,2}\s+december\b/i.test(r.text));
 if(!december.length||!january.length)return partial("dated-exceptions-not-found");
 const years=new Set([headingYear]);
 for(const {text} of january){
  const matches=[...text.matchAll(/\b\d{4}\b/g)].map(m=>Number(m[0]));
  if(matches.length!==1||![headingYear,headingYear+1].includes(matches[0]))return partial("ambiguous-january-year");
  years.add(matches[0]);
 }
 // Preserve all scoped programme text, including provisos and unexpected
 // additional rows. No inference of individual dates or actual occurrence.
 // Navigation outside the two structural anchors is deliberately excluded.
 const facts=programme.map(({text},i)=>({
  scope:"borough-festive-programme:"+headingYear,
  field:i>marker?"schedule":"policy",
  value:text
 }));
 return {quality:"complete",version,years:[...years].sort((a,b)=>a-b),facts};
}


function extractActon(body){
 const refuse=reason=>partial(reason,actonVersion);
 let rows;
 try{rows=contentRows(new TextDecoder("utf-8",{fatal:true}).decode(body));}catch{return refuse("invalid-or-complex-html");}
 const title=rows.map((row,index)=>({row,index})).filter(({row})=>row.heading==="h2"&&/^bad weather and acton market closures$/i.test(row.text));
 if(title.length!==1)return refuse("closure-heading-not-unique");
 const start=title[0].index+1;
 // The rendered notice has an introductory section and two enumerated
 // reasons. Footer/copyright is not evidence of the policy's effective year.
 const tail=rows.slice(start);
 const footer=tail.findIndex(r=>/^copyright\b/i.test(r.text));
 const programme=footer===-1?tail:tail.slice(0,footer);
 const weather=programme.map((row,index)=>({row,index})).filter(({row})=>/^(?:1[.)]\s*)?weather$/i.test(row.text));
 const winter=programme.map((row,index)=>({row,index})).filter(({row})=>/^(?:2[.)]\s*)?late december to early january\s*\(christmas\s*&\s*new year\)$/i.test(row.text));
 if(weather.length!==1||winter.length!==1||weather[0].index<1||winter[0].index<=weather[0].index+1||winter[0].index>=programme.length-1)return refuse("closure-sections-not-established");
 if(programme.length>60||programme.some(r=>r.text.length>4000))return refuse("unexpected-closure-layout");
 const intro=programme.slice(0,weather[0].index);
 const weatherRows=programme.slice(weather[0].index+1,winter[0].index);
 const winterRows=programme.slice(winter[0].index+1);
 if(!intro.some(r=>/\bmarket\b/i.test(r.text)&&/\bopen\b/i.test(r.text))||
    !weatherRows.some(r=>/\bweather\b/i.test(r.text)&&/\bclos(?:e|es|ed|ure)\b/i.test(r.text))||
    !winterRows.some(r=>/\bclos(?:e|es|ed|ure)\b/i.test(r.text)&&/\b(?:christmas|december)\b/i.test(r.text))||
    !winterRows.some(r=>/\b(?:reopens?|reopening|opens?)\b/i.test(r.text)&&/\bjanuary\b/i.test(r.text)))return refuse("closure-content-not-established");
 // If explicit years or newly inserted headings appear, the old standing
 // adapter no longer establishes scope; force editorial inspection.
 if(programme.some(r=>/\b(?:19|20)\d{2}\b/.test(r.text))||
    programme.some((r,i)=>r.heading&&r.heading!=="h5"&&i!==weather[0].index&&i!==winter[0].index))return refuse("dated-or-unexpected-policy");
 const facts=programme.map(({text},i)=>({
  scope:i<weather[0].index?"acton-standing:ordinary":i<winter[0].index?"acton-standing:weather":"acton-standing:winter",
  field:"policy",value:text
 }));
 return {quality:"complete",version:actonVersion,scopeKind:"standing",years:[],facts};
}

const months=["January","February","March","April","May","June","July","August","September","October","November","December"];
const weekdays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function listingDay(text){
 const match=/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday) (\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})$/.exec(text);
 if(!match)return null;
 const year=Number(match[4]),month=months.indexOf(match[3]),day=Number(match[2]);
 if(year<1900||year>9999)return null;
 const date=new Date(Date.UTC(year,month,day));
 if(date.getUTCMonth()!==month||date.getUTCDate()!==day||weekdays[date.getUTCDay()]!==match[1])return null;
 return date.toISOString().slice(0,10);
}
function listingHours(text){
 // The rendered listing may expose both 12-hour and 24-hour representations.
 // Require the two representations to agree when both are present.
 const m=/^(\d{1,2}):([0-5]\d)\s*(am|pm)\s+(\d{1,2}):([0-5]\d)\s*(am|pm)(?:\s+([01]\d|2[0-3]):([0-5]\d)\s+([01]\d|2[0-3]):([0-5]\d))?$/i.exec(text);
 if(!m||Number(m[1])<1||Number(m[1])>12||Number(m[4])<1||Number(m[4])>12)return null;
 const minutes=(h,min,period)=>(Number(h)%12+(period.toLowerCase()==="pm"?12:0))*60+Number(min);
 const start=minutes(m[1],m[2],m[3]),end=minutes(m[4],m[5],m[6]);
 if(end<=start||m[7]&&(start!==Number(m[7])*60+Number(m[8])||end!==Number(m[9])*60+Number(m[10])))return null;
 const format=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 return format(start)+"–"+format(end);
}
function extractRuislip(body){
 const refuse=reason=>partial(reason,ruislipVersion);
 let rows;
 try{rows=contentRows(new TextDecoder("utf-8",{fatal:true}).decode(body),{separators:true});}catch{return refuse("invalid-or-complex-html");}
 const filter=rows.map((row,index)=>({row,index})).filter(({row})=>/^filtering by:\s*ruislip$/i.test(row.text));
 if(filter.length!==1)return refuse("ruislip-filter-not-established");
 const tail=rows.slice(filter[0].index+1);
 const separators=tail.map((row,i)=>row.heading==="separator"?i:-1).filter(i=>i>=0);
 if(separators.length!==1)return refuse("upcoming-archive-boundary-not-established");
 const facts=[],years=new Set(),identities=new Set();
 for(const [phase,section] of [["upcoming",tail.slice(0,separators[0])],["archive",tail.slice(separators[0]+1)]]){
  const headings=section.map((row,index)=>({row,index})).filter(({row})=>row.heading==="h1"&&/^Ruislip\b/i.test(row.text));
  if(!headings.length||headings.length>150)return refuse("listing-section-incomplete");
  // Date badge/category precede the title; they are not authoritative
  // full dates. Reject unrecognized content before the first title.
  const isBadge=text=>/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec) \d{1,2}(?: \d{1,2}:\d{2}\s*(?:am|pm)(?: \d{1,2}:\d{2})?)?$/i.test(text);
  const isPrelude=row=>!row.heading&&(row.text==="Ruislip"||isBadge(row.text));
  if(!section.slice(0,headings[0].index).every(isPrelude))return refuse("unexpected-listing-preamble");
  let previousDate=null;
  for(let n=0;n<headings.length;n++){
   const {row,index}=headings[n];
   const card=section.slice(index+1,headings[n+1]?.index??section.length);
   if(card.some(r=>r.heading)||card.length<4||card.length>20)return refuse("unexpected-listing-card");
   const dates=card.map((r,i)=>({i,day:listingDay(r.text)})).filter(x=>x.day);
   if(dates.length!==1||dates[0].i!==0)return refuse("listing-date-not-established");
   const day=dates[0].day;
   if(previousDate&&(phase==="upcoming"?day<previousDate:day>previousDate))return refuse("listing-order-unexpected");
   previousDate=day;
   const hours=listingHours(card[1].text);
   if(!hours||!/^Duck Pond (?:Ruislip|Market)(?:\s*\(map\))?$/i.test(card[2].text))return refuse("listing-hours-or-venue-not-established");
   const end=card.findIndex(r=>/^View Event\s*(?:→)?$/i.test(r.text));
   if(end<3||!card.slice(end+1).every(isPrelude))return refuse("listing-card-boundary-not-established");
   const details=card.slice(3,end).filter(r=>!/^Google Calendar(?:\s+ICS)?$|^ICS$/i.test(r.text));
   const title=normalize(row.text);
   const key=day+":"+title.toLowerCase()+":"+hours;
   if(identities.has(key))return refuse("duplicate-listing");
   identities.add(key);
   years.add(Number(day.slice(0,4)));
   // Short stable title hash prevents collisions between same-day listings.
   // The phase is source presentation, not proof the event occurred.
   const scope="ruislip-listing:"+phase+":"+day+":"+createHash("sha256").update(title.toLowerCase()+"|"+hours).digest("hex").slice(0,24);
   for(const [field,value] of [["name",title],["date",day],["hours",hours],["venue",card[2].text],...details.map(r=>["schedule",r.text])]){
    if(value.length>4000)return refuse("listing-value-too-long");
    facts.push({scope,field,value});
   }
  }
 }
 if(facts.length>1000)return refuse("listing-fact-limit");
 return {quality:"complete",version:ruislipVersion,scopeKind:"multi-year-listing",years:[...years].sort((x,y)=>x-y),facts};
}

function extractWestminster(body){
 const refuse=reason=>partial(reason,westminsterVersion);
 let rows;
 try{rows=contentRows(new TextDecoder("utf-8",{fatal:true}).decode(body),{links:true});}catch{return refuse("invalid-or-complex-html");}
 const exact=(heading,text)=>rows.map((r,i)=>r.heading===heading&&r.text.toLowerCase()===text?i:-1).filter(i=>i>=0);
 const title=exact("h1","street trading compliance");
 const standard=exact("h2","street trading and temporary licence standard conditions");
 const casual=exact("h2","casual trader licence conditions");
 const updates=rows.map((r,i)=>/^Last updated:\s+\d{1,2} [A-Za-z]+ \d{4}$/i.test(r.text)?i:-1).filter(i=>i>=0);
 if([title,standard,casual,updates].some(x=>x.length!==1)||!(title[0]<standard[0]&&standard[0]<casual[0]&&casual[0]<updates[0]))return refuse("policy-boundaries-not-established");
 const sections=[
  ["overview",rows.slice(title[0]+1,standard[0])],
  ["standard",rows.slice(standard[0]+1,casual[0])],
  ["casual",rows.slice(casual[0]+1,updates[0])]
 ];
 const facts=[];
 for(const [name,section] of sections){
  if(section.length<1||section.length>50||section.some(r=>r.text.length>4000))return refuse("policy-section-incomplete");
  if(name==="overview"){
   if(!section.some(r=>/\blicen[cs]es?\b/i.test(r.text)&&/\bconditions\b/i.test(r.text)))return refuse("policy-overview-incomplete");
  }else{
   const label=name==="standard"?/^Street trading licence standard conditions\b/i:/^Conditions for casual licence holders\b/i;
   const docs=section.filter(r=>label.test(r.text)&&r.references?.length);
   if(docs.length!==1||docs[0].references.length!==1||!section.some(r=>/\binspections?\b/i.test(r.text)))return refuse("policy-document-or-text-incomplete");
   let url;
   try{url=new URL(docs[0].references[0],westminsterId.slice(7));}catch{return refuse("invalid-document-link");}
   if(url.protocol!=="https:"||url.origin!=="https://www.westminster.gov.uk"||url.username||url.password||url.hash||url.href.length>2048)return refuse("unapproved-document-link");
   // Record link identity only. Never request the linked document.
   facts.push({scope:"westminster-standing:"+name,field:"policy",value:"Document URL: "+url.href});
  }
  for(const row of section){
   // The contents navigation is not itself a substantive policy.
   if(name==="overview"&&(row.heading==="h2"&&row.text==="Page contents"||["Street trading and temporary licence standard conditions","Casual trader licence conditions"].includes(row.text)))continue;
   if(row.heading)return refuse("unexpected-policy-heading");
   facts.push({scope:"westminster-standing:"+name,field:"policy",value:row.text});
  }
 }
 const update=rows[updates[0]].text;
 // Preserve publication metadata as metadata, not an event edition year.
 facts.push({scope:"westminster-standing:page-metadata",field:"policy",value:update});
 return {quality:"complete",version:westminsterVersion,scopeKind:"standing",years:[],facts};
}

export function extractMonitoringSource(id,retrieval){
 if(id!==sourceId&&id!==actonId&&id!==ruislipId&&id!==westminsterId)return partial("unsupported-source");
 const adapterVersion=id===westminsterId?westminsterVersion:id===ruislipId?ruislipVersion:id===actonId?actonVersion:version;
 if(retrieval?.kind!=="http"||retrieval.status!==200||!Buffer.isBuffer(retrieval.body)||
    retrieval.body.length===0||retrieval.body.length>2097152||
    typeof retrieval.contentType!=="string"||!/^text\/html(?:\s*;|$)/i.test(retrieval.contentType))return partial("unsupported-response",adapterVersion);
 if(createHash("sha256").update(retrieval.body).digest("hex")!==retrieval.rawDigest)return partial("body-digest-mismatch",adapterVersion);
 return id===westminsterId?extractWestminster(retrieval.body):id===ruislipId?extractRuislip(retrieval.body):id===actonId?extractActon(retrieval.body):extractBorough(retrieval.body);
}
