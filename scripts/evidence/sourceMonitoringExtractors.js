// Read-only HTML parser for one exact pilot source. parse5 constructs an
// inert tree; no script, external resource, DOM event, or network execution.
import {parse} from "parse5";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {TextDecoder} from "node:util";

const sourceId="source:https://boroughmarket.org.uk/events/bank-holiday-opening-times/";
const version="borough-festive-v1";
const normalize=value=>value.normalize("NFC").replace(/\s+/gu," ").trim();
const skipped=new Set(["script","style","noscript","template","nav","footer","header","aside","form","svg"]);
const blocks=new Set(["address","article","blockquote","div","h1","h2","h3","h4","h5","h6","li","main","ol","p","section","table","td","th","tr","ul","br","hr"]);
const partial=reason=>({quality:"partial",version,reason,years:[],facts:[]});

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
 function visit(node){
  const name=node.tagName;
  if(skipped.has(name)||(node.attrs??[]).some(a=>a.name==="hidden"||(a.name==="aria-hidden"&&a.value==="true")))return;
  if(node.nodeName==="#text"){pending+=node.value;return;}
  const block=blocks.has(name);
  if(block)flush();
  const before=heading;
  if(/^h[1-6]$/.test(name??""))heading=name;
  for(const child of node.childNodes??[])visit(child);
  if(block)flush();
  heading=before;
 }
 visit(root);flush();
 return rows;
}

function extractBorough(body){
 let html;
 try{html=new TextDecoder("utf-8",{fatal:true}).decode(body);}catch{return partial("invalid-utf8");}
 const rows=contentRows(html);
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

export function extractMonitoringSource(id,retrieval){
 if(id!==sourceId)return partial("unsupported-source");
 if(retrieval?.kind!=="http"||retrieval.status!==200||!Buffer.isBuffer(retrieval.body)||
    retrieval.body.length===0||retrieval.body.length>2097152||
    typeof retrieval.contentType!=="string"||!/^text\/html(?:\s*;|$)/i.test(retrieval.contentType))return partial("unsupported-response");
 if(createHash("sha256").update(retrieval.body).digest("hex")!==retrieval.rawDigest)return partial("body-digest-mismatch");
 return extractBorough(retrieval.body);
}
