import process from "node:process";
import {Buffer} from "node:buffer";
import {openSync,fstatSync,readSync,closeSync} from "node:fs";
import {applyMonitoringOperatorRecovery} from "./sourceMonitoringOperatorRecovery.js";
try{
 const [mode,file,...extra]=process.argv.slice(2);
 if(!mode||!file||extra.length)throw Error("Explicit mode and approval file required");
 const fd=openSync(file,"r");
 let envelope;
 try{
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.size<1||stat.size>16384)throw Error("Invalid approval file");
  const bytes=Buffer.alloc(16385);
  let offset=0,n;
  while(offset<bytes.length&&(n=readSync(fd,bytes,offset,bytes.length-offset,null))>0)offset+=n;
  if(offset!==stat.size||offset>16384)throw Error("Approval file changed or exceeds limit");
  envelope=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,offset)));
 }finally{closeSync(fd);}
 const result=await applyMonitoringOperatorRecovery({mode,env:process.env,envelope});
 console.log(JSON.stringify(result,null,2));
}catch{
 console.error("Monitoring recovery not confirmed. Reinspect durable state before any retry; partial writes may have succeeded.");
 process.exitCode=1;
}
