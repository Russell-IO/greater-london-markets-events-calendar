import {open,readFile,rename,unlink} from "node:fs/promises";
import {dirname} from "node:path";
import {randomUUID} from "node:crypto";

// Single-host, POSIX filesystem primitive. All writers must cooperate.
// A stale lock fails closed; recovery requires confirming no active writer.
// The caller supplies an existing authoritative JSON file, not a new store.
export function createMonitoringFileTransaction(path){
 if(typeof path!=="string"||!path)throw Error("Missing transaction path");
 return async mutate=>{
  const lockPath=path+".lock";
  const lock=await open(lockPath,"wx",0o600);
  const temp=path+"."+randomUUID()+".tmp";
  let created=false;
  try{
   const current=JSON.parse(await readFile(path,"utf8"));
   const next=await mutate(current);
   if(next===null)return false;
   const file=await open(temp,"wx",0o600);
   created=true;
   try{
    await file.writeFile(JSON.stringify(next,null,2)+"\n");
    await file.sync();
   }finally{await file.close();}
   await rename(temp,path);
   created=false;
   const directory=await open(dirname(path),"r");
   try{await directory.sync();}finally{await directory.close();}
   return true;
  }finally{
   try{if(created)await unlink(temp);}
   finally{try{await lock.close();}finally{await unlink(lockPath);}}
  }
 };
}
