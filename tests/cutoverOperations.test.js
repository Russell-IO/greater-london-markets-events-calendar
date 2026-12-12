import {Buffer} from "node:buffer";
import {createCurrentReader,createCutoverOperations} from "../scripts/ci/cutoverOperations.js";
import {CUTOVER} from "../scripts/ci/cutoverPlan.js";
const repo="SachinKainth/greater-london-markets-events-calendar",ref="a".repeat(40),other="b".repeat(40);
const paths={
 "config/calendar.config.js":"// config\nexport const ACTIVE_YEAR = 2026;\n",
 "config/postcode.config.js":"// gate\nexport const POSTCODE_RELEASE = Object.freeze({enabled:false,snapshotSha256:null});\n",
 "docs/architecture/postcode-published-lock.json":JSON.stringify({schemaVersion:1,status:"approved-published"}),
 "data/2027/calendar.json":JSON.stringify({year:2027,individualEvents:[{}]})
};
function fixture({changes={},advance=false,protectedMain=true,missing=null}={}){
 let reads=0;const calls=[];
 const fetchImpl=async(url,opts)=>{
  const path=url.split("/repos/"+repo)[1];calls.push({path,method:opts.method,accept:opts.headers.Accept});
  if(path==="/branches/main")return {ok:true,json:async()=>({name:"main",protected:protectedMain,commit:{sha:++reads===2&&advance?other:ref}})};
  const [name,query]=path.slice(10).split("?");
  if(query!=="ref="+ref)throw Error("Unexpected ref");
  if(name===missing)return {ok:false,status:404};
  const value={...paths,...changes}[name];
  return {ok:true,body:{getReader:()=>{
   let done=false;
   return {read:async()=>done?{done:true}:(done=true,{done:false,value:Buffer.from(value)}),cancel:async()=>{}};
  }}};
 };
 return {calls,current:createCurrentReader({token:"test",fetchImpl}),fetchImpl};
}
test("read exact main, parse literals without executing configuration, confirm main again",async()=>{
 const f=fixture();
 expect(await f.current()).toEqual({sha:ref,year:2026,postcode:{enabled:false,snapshotSha256:null},lock:JSON.parse(paths["docs/architecture/postcode-published-lock.json"]),data:JSON.parse(paths["data/2027/calendar.json"])});
 expect(f.calls.filter(c=>c.path==="/branches/main")).toHaveLength(2);
 expect(f.calls.filter(c=>c.path.startsWith("/contents/")).every(c=>c.path.endsWith("?ref="+ref)&&c.accept==="application/vnd.github.raw+json")).toBe(true);
 expect(f.calls.every(c=>c.method==="GET")).toBe(true);
});
test("read actual activated configuration independently of checked-out year",async()=>{
 const f=fixture({changes:{"config/calendar.config.js":"export const ACTIVE_YEAR = 2027;","config/postcode.config.js":"export const POSTCODE_RELEASE = Object.freeze({enabled:true,snapshotSha256:"+JSON.stringify(CUTOVER.snapshot)+"});"}});
 expect(await f.current()).toMatchObject({sha:ref,year:2027,postcode:{enabled:true,snapshotSha256:CUTOVER.snapshot}});
});
test.each([
 [{advance:true},"Main changed"],
 [{protectedMain:false},"Untrusted main"],
 [{missing:"data/2027/calendar.json"},"HTTP 404"],
 [{changes:{"config/calendar.config.js":"export const ACTIVE_YEAR = 2026;\nthrow Error('unexpected');"}},"Unexpected year"],
 [{changes:{"config/postcode.config.js":"export const POSTCODE_RELEASE = process.env;"}},"Unexpected postcode"],
 [{changes:{"data/2027/calendar.json":"{"}},"Invalid release lock or target data"],
 [{changes:{"config/calendar.config.js":"a".repeat(16385)}},"exceeds bound"]
])("fail closed on invalid or stale repository state %#",async(opts,message)=>{
 await expect(fixture(opts).current()).rejects.toThrow(message);
});
test("construct every controller operation with no side effects",()=>{
 const f=fixture();
 const ops=createCutoverOperations({token:"test",fetchImpl:f.fetchImpl});
 expect(Object.keys(ops).sort()).toEqual(["closeUnmerged","current","expireActivation","inspect","merge","open","verifyCandidate","verifyProduction"]);
 expect(f.calls).toHaveLength(0);
});
