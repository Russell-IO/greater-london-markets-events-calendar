import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {createNotificationOutbox} from "../scripts/ci/cutoverNotificationOutbox.js";
import {terminalEvidenceLines} from "../scripts/ci/cutoverTerminalEvidence.js";
import {newLedger,nextLedger} from "../scripts/ci/cutoverLedger.js";
const key="calendar-2027:1:premerge-failed",email={key,subject:"Outcome",text:"Original report"};
test("outbox persists one payload despite lost write response and later changed evidence",async()=>{
 let file=null,writes=0,builds=0;
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/contents/")[1].split("?")[0];
  if(opts.method==="GET")return file?{ok:true,json:async()=>file}:{status:404};
  writes++;const body=JSON.parse(opts.body),bytes=Buffer.from(body.content,"base64");
  expect(body.branch).toBe("ops/calendar-2027-cutover-state");
  file={type:"file",path,encoding:"base64",content:body.content,size:bytes.length,sha:createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")};
  throw Error("lost response");
 };
 const prepare=createNotificationOutbox({token:"test",fetchImpl,delay:async()=>{}});
 expect(await prepare(key,async()=>{builds++;return email;})).toEqual(email);
 expect(await prepare(key,async()=>{builds++;return {...email,text:"Changed"};})).toEqual(email);
 expect(writes).toBe(1);expect(builds).toBe(1);
 file.sha="bad";
 await expect(prepare(key,async()=>email)).rejects.toThrow("integrity mismatch");
});
test("failed baseline retains diagnostic artifact without claiming authoritative success",()=>{
 const at="2027-01-01T00:00:00.000Z",commit="a".repeat(40);
 const ledger=nextLedger(newLedger(),{type:"premerge-failed",at,runId:"1"},0);
 const record={commit,revision:0,at,digest:"sha256:"+"b".repeat(64),hosts:{"github-pages":"unconfirmed","cloudflare-production":"unconfirmed"},privacy:"unconfirmed",artifacts:[],diagnostics:{hosts:{"github-pages":"checks-passed-in-failed-run","cloudflare-production":"checks-incomplete"},artifact:{runId:8,runAttempt:1,artifactId:9}}};
 const lines=terminalEvidenceLines(ledger,[record]).join("\n");
 expect(lines).toContain("Baseline observed commit: "+commit);
 expect(lines).toContain("diagnostic-only failed run");
 expect(lines).toContain("actions/runs/8 (attempt 1, artifact 9)");
 expect(lines).toContain("GitHub Pages unconfirmed");
});
