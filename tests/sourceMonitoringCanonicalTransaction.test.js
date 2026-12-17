/** @jest-environment node */
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {prepareMonitoringEvidence} from "../scripts/evidence/sourceMonitoringEvidence.js";
import {createTransactionalMonitoringAppend} from "../scripts/evidence/sourceMonitoringTransactionalAppend.js";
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
test("rejects unvalidated direct staging in audit order",async()=>{
 const transaction=createCanonicalMonitoringTransaction(root);
 expect(await transaction(async tx=>{
  expect(await tx.readBatches()).toEqual([{observations:[1]},{observations:[2]}]);
  return tx.stageAppend({batchIndex:0,batch:{observations:[1,3]},accessEvidence:null});
 })).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual({observations:[1]});
 expect(JSON.parse(await readFile(join(folder,"b.json"),"utf8"))).toEqual({observations:[2]});
});
test("refuses access evidence without a valid canonical observation",async()=>{
 expect(await createCanonicalMonitoringTransaction(root)(tx=>tx.stageAppend({batchIndex:0,batch:{},accessEvidence:{fixture:true}}))).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual({observations:[1]});
});

test("persists access provenance atomically and rejects conflicting replays",async()=>{
 const config=JSON.parse(await readFile("docs/architecture/source-monitoring-pilot.json","utf8"));
 const {sourceId,anchorObservationId}=config.sources[0],url=sourceId.slice(7);
 const anchor={id:anchorObservationId,sourceId,url,publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 const current=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]},{schemaVersion:1,year:2027,observations:[],checks:[]}];
 await writeFile(join(folder,"a.json"),JSON.stringify(current[0]));
 await writeFile(join(folder,"b.json"),JSON.stringify(current[1]));
 const consultedAt="2026-12-23T12:00:00.000Z";
 const accessEvidence={sourceId,url,robotsUrl:new URL(url).origin+"/robots.txt",retrievedAt:Date.parse(consultedAt)-1000,rawDigest:"a".repeat(64),product:"fixture",termsReviewRef:"fixture",decision:"allowed"};
 const input={config,batches:current,report:{rows:[]},sourceId,targetYear:2027,consultedAt,result:{kind:"budget-deferred"},accessEvidence};
 const prepared=prepareMonitoringEvidence(input);
 const amendment={expectedBatches:current,...prepared,accessEvidence};
 const append=()=>createTransactionalMonitoringAppend({transaction:createCanonicalMonitoringTransaction(root)});
 expect(await append()({...amendment,accessEvidence:null})).toBe(false);
 expect(await append()({...amendment,accessEvidence:{...accessEvidence,rawDigest:"b".repeat(64)}})).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual(current[0]);
 expect(await append()(amendment)).toBe(true);
 const stored=await Promise.all(["a.json","b.json"].map(async name=>JSON.parse(await readFile(join(folder,name),"utf8"))));
 expect(stored).toEqual(prepared.batches);
 expect(stored[0].observations[1].monitoring.accessEvidence).toEqual(accessEvidence);
 expect(await append()(amendment)).toBe(false);
 expect(prepareMonitoringEvidence({...input,batches:stored}).changed).toBe(false);
 expect(()=>prepareMonitoringEvidence({...input,batches:stored,accessEvidence:{...accessEvidence,rawDigest:"b".repeat(64)}})).toThrow("Conflicting replay");
 expect(()=>prepareMonitoringEvidence({...input,accessEvidence:{...accessEvidence,body:"raw robots content"}})).toThrow("monitoring access evidence");
});

test("direct staging without access provenance must still preserve all historical data",async()=>{
 const config=JSON.parse(await readFile("docs/architecture/source-monitoring-pilot.json","utf8"));
 const {sourceId,anchorObservationId}=config.sources[0],url=sourceId.slice(7);
 const anchor={id:anchorObservationId,sourceId,url,publisher:"Fixture",role:"primary-operator",consultedOn:"2026-12-17",timePrecision:"date",publicationDate:null,outcome:"retrieved-page-text",locator:"Fixture",facts:"Fixture"};
 const current=[{schemaVersion:1,year:2027,observations:[anchor],checks:[]},{schemaVersion:1,year:2027,observations:[],checks:[]}];
 await writeFile(join(folder,"a.json"),JSON.stringify(current[0]));
 await writeFile(join(folder,"b.json"),JSON.stringify(current[1]));
 const prepared=prepareMonitoringEvidence({config,batches:current,report:{rows:[]},sourceId,targetYear:2027,consultedAt:"2026-12-23T12:00:00.000Z",result:{kind:"access-refused"}});
 const stage={batchIndex:0,batch:prepared.batches[0],observationId:prepared.observation.id,accessEvidence:null};
 const transaction=createCanonicalMonitoringTransaction(root);
 const submit=change=>transaction(tx=>tx.stageAppend(change));
 expect(await submit({...stage,batch:{...stage.batch,observations:[{...anchor,facts:"tampered"},prepared.observation]}})).toBe(false);
 expect(await submit({...stage,batch:{...stage.batch,checks:[{status:"supported"}]}})).toBe(false);
 expect(await submit({...stage,observationId:anchor.id})).toBe(false);
 expect(await submit({...stage,batch:{...stage.batch,observations:[anchor,{...prepared.observation,monitoring:{...prepared.observation.monitoring,editorialStatus:"verified"}}]}})).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual(current[0]);
 expect(await submit(stage)).toBe(true);
 expect(await submit(stage)).toBe(false);
 expect(JSON.parse(await readFile(join(folder,"a.json"),"utf8"))).toEqual(prepared.batches[0]);
 expect(JSON.parse(await readFile(join(folder,"b.json"),"utf8"))).toEqual(current[1]);
});
