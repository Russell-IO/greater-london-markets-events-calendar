/** @jest-environment node */
import {createHash} from "node:crypto";
import {createMonitoringPublicationReader} from "../scripts/evidence/sourceMonitoringPublicationReader.js";
const a="a".repeat(40),b="b".repeat(40),t="c".repeat(40),u="d".repeat(40);
const path="docs/research/evidence/2027/published-verification/a.json";
const bytes=Buffer.from(JSON.stringify({schemaVersion:1,year:2027,observations:[],checks:[]}));
const id=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
function fixture(){
 const entry={path,type:"blob",mode:"100644",sha:id,size:bytes.length};
 const routes=new Map([
 ["/git/ref/heads/main",{ref:"refs/heads/main",object:{type:"commit",sha:a}}],
 ["/git/commits/"+a,{sha:a,tree:{sha:t}}],
 ["/git/commits/"+b,{sha:b,tree:{sha:u}}],
 ["/git/trees/"+t+"?recursive=1",{sha:t,truncated:false,tree:[entry]}],
 ["/git/trees/"+u+"?recursive=1",{sha:u,truncated:false,tree:[entry,{path:"config/example.js",type:"blob",mode:"100644",sha:b}]}],
 ["/git/blobs/"+id,{sha:id,encoding:"base64",size:bytes.length,content:bytes.toString("base64")}]
 ]);
 const fetchImpl=jest.fn(async(url,options)=>{
  expect(options.method).toBe("GET");expect(options.redirect).toBe("error");
  const key=url.split("greater-london-markets-events-calendar")[1];
  return new Response(JSON.stringify(routes.get(key)??{}),{status:routes.has(key)?200:404});
 });
 return {routes,reader:createMonitoringPublicationReader({token:"fixture",fetchImpl})};
}
test("reads pinned canonical blobs and complete repository diff",async()=>{
 const {reader}=fixture();
 expect(await reader.mainHead()).toBe(a);
 expect(await reader.snapshot(a)).toEqual({commitSha:a,files:[{path,batch:JSON.parse(bytes.toString())}]});
 expect(await reader.changedPaths(a,b)).toEqual(["config/example.js"]);
});
test("rejects truncated tree, wrong blob bytes and mutable refs",async()=>{
 const {reader,routes}=fixture();
 await expect(reader.snapshot("main")).rejects.toThrow("immutable");
 const key="/git/trees/"+t+"?recursive=1",tree=routes.get(key);
 routes.set(key,{...tree,truncated:true});
 await expect(reader.snapshot(a)).rejects.toThrow("Incomplete");
 routes.set(key,tree);
 const blobKey="/git/blobs/"+id;
 routes.set(blobKey,{...routes.get(blobKey),content:Buffer.alloc(bytes.length).toString("base64")});
 await expect(reader.snapshot(a)).rejects.toThrow("integrity");
});
