/** @jest-environment node */
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createMonitoringFileTransaction} from "../scripts/evidence/sourceMonitoringFileTransaction.js";
let dir,path;
beforeEach(async()=>{
 dir=await mkdtemp(join(tmpdir(),"monitoring-"));
 path=join(dir,"fixture.json");
 await writeFile(path,JSON.stringify({observations:[1]}));
});
afterEach(async()=>rm(dir,{recursive:true,force:true}));
test("persists a committed update across adapter instances",async()=>{
 expect(await createMonitoringFileTransaction(path)(async current=>({observations:[...current.observations,2]}))).toBe(true);
 expect(await createMonitoringFileTransaction(path)(async current=>{
  expect(current.observations).toEqual([1,2]);
  return null;
 })).toBe(false);
});
test("failed mutation preserves original and releases lock",async()=>{
 const transact=createMonitoringFileTransaction(path);
 await expect(transact(async()=>{throw Error("fixture failure");})).rejects.toThrow("fixture failure");
 expect(JSON.parse(await readFile(path,"utf8"))).toEqual({observations:[1]});
 expect(await transact(async()=>null)).toBe(false);
});
test("existing lock refuses concurrent writer",async()=>{
 await writeFile(path+".lock","");
 const mutate=jest.fn();
 await expect(createMonitoringFileTransaction(path)(mutate)).rejects.toMatchObject({code:"EEXIST"});
 expect(mutate).not.toHaveBeenCalled();
});
