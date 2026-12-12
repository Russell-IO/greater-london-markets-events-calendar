import process from "node:process";
import {execFileSync} from "node:child_process";
import {rehearsalCheckIdentity,assertRehearsalMarker} from "./cutoverMergeRehearsalCheck.js";
try{
 const e=process.env;
 const identity=rehearsalCheckIdentity({baseRef:e.GITHUB_BASE_REF,headRef:e.GITHUB_HEAD_REF,baseSha:e.REHEARSAL_BASE_SHA,headSha:e.REHEARSAL_HEAD_SHA});
 const git=args=>execFileSync("git",args,{encoding:"utf8",maxBuffer:65536,timeout:10000,stdio:["ignore","pipe","ignore"]});
 const diff=git(["diff","--name-status","--no-renames",e.REHEARSAL_BASE_SHA,e.REHEARSAL_HEAD_SHA,"--"]);
 const content=git(["show",e.REHEARSAL_HEAD_SHA+":"+identity.path]);
 assertRehearsalMarker(identity,diff,content);
 console.log("Isolated synthetic marker check passed");
}catch{
 console.error("Isolated synthetic marker check rejected");
 process.exitCode=1;
}
