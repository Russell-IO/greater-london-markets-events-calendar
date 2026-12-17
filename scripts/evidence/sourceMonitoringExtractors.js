// Read-only HTML parser for one exact pilot source. parse5 constructs an
// inert tree; no script, external resource, DOM event, or network execution.
import {parse} from "parse5";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {TextDecoder} from "node:util";

const sourceId="source:https://boroughmarket.org.uk/events/bank-holiday-opening-times/";
const version="borough-festive-v1";
const actonId="source:https://www.actonmarket.co.uk/market-closures-and-bad-weather";
const actonVersion="acton-standing-closure-v1";
const normalize=value=>value.normalize("NFC").replace(/\s+/gu," ").trim();
const skipped=new Set(["script","style","noscript","template","nav","footer","header","aside","form","svg"]);
const blocks=new Set(["address","article","blockquote","div","h1","h2","h3","h4","h5","h6","li","main","ol","p","section","table","td","th","tr","ul","br","hr"]);
const partial=(reason,adapterVersion=version)=>({quality:"partial",version:adapterVersion,reason,years:[],facts:[]});

function contentRows(html){
 const root=parse(html);
 const rows=[];
 let pending="";
 let heading="";
 function flush(){
  const text=normalize(pending);
  if(text)rows.push({heading,text});
  pending="";
 }
 let visited=0;
 function visit(node,depth=0){
  if(depth>100||++visited>50000)throw Error("HTML traversal limit");
  const name=node.tagName;
  if(skipped.has(name)||(node.attrs??[]).some(a=>a.name==="hidden"||(a.name==="aria-hidden"&&a.value==="true")))return;
  if(node.nodeName==="#text"){pending+=node.value;return;}
  const block=blocks.has(name);
  if(block)flush();
  const before=heading;
  if(/^h[1-6]$/.test(name??""))heading=name;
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

export function extractMonitoringSource(id,retrieval){
 if(id!==sourceId&&id!==actonId)return partial("unsupported-source");
 const adapterVersion=id===actonId?actonVersion:version;
 if(retrieval?.kind!=="http"||retrieval.status!==200||!Buffer.isBuffer(retrieval.body)||
    retrieval.body.length===0||retrieval.body.length>2097152||
    typeof retrieval.contentType!=="string"||!/^text\/html(?:\s*;|$)/i.test(retrieval.contentType))return partial("unsupported-response",adapterVersion);
 if(createHash("sha256").update(retrieval.body).digest("hex")!==retrieval.rawDigest)return partial("body-digest-mismatch",adapterVersion);
 return id===actonId?extractActon(retrieval.body):extractBorough(retrieval.body);
}
