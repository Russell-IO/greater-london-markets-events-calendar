/** @jest-environment node */
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createCanonicalMonitoringTransaction} from "../scripts/evidence/sourceMonitoringCanonicalTransaction.js";
let root,folder;
beforeEach(async()=>{
 root=await mkdtemp(join(tmpdir(),"canonical-monitoring-"));
 folder=join(root,"docs/research/evidence/2027/published-verification");
 await mkdir(folder,{recursive:true});
 await writeFile(join(folder,"b.json"),'{"observations":[2]}');
 await writeFile(join(folder,"a.json"),'{"observations":[1]}');
});
afterEach(async()=>rm(root,{recursive:true,force:true}));
test("updates only selected canonical batch in audit order",async()=>{
 const transaction=createCanonicalMonitoringTransaction(root);
 expect(await transaction(async tx=>{
  expect(await tx.readBatches()).toEqual([{observations:[1]},{observations:[2]}]);
  return tx.stageAppend({batchIndex:0,batch:{observations:[1,3]},accessEvidence:null});
 })).toBe(true);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual({observations:[1,3]});
 expect(JSON.parse(await readFile(join(folder,"b.json"),"utf8"))).toEqual({observations:[2]});
});
test("refuses access evidence until canonical schema supports it",async()=>{
 expect(await createCanonicalMonitoringTransaction(root)(tx=>tx.stageAppend({batchIndex:0,batch:{},accessEvidence:{fixture:true}}))).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual({observations:[1]});
});
