/** @jest-environment node */
import {readFileSync} from "node:fs";
import {EventEmitter} from "node:events";
import {Buffer} from "node:buffer";
import {createHash} from "node:crypto";
import {retrieveMonitoringSource} from "../scripts/evidence/sourceMonitoringTransport.js";
import {classifyObservation} from "../scripts/evidence/sourceMonitoringDetector.js";
const disabled=JSON.parse(readFileSync("docs/architecture/source-monitoring-pilot.json","utf8"));
const config={...disabled,enabled:true,approvedForNetwork:true};
const sourceId=config.sources[0].sourceId;
const url=sourceId.slice(7);
const now=Date.parse("2026-12-23T12:00:00Z");
const approval={sourceId,url,kind:"source",termsAllowed:true,robotsAllowed:true,reviewRef:"synthetic",reviewedAt:now-1000,expiresAt:now+60000};
const context={config,sourceId,url,kind:"source",approvals:[approval],addresses:["1.1.1.1"],runId:"test",runStartedAt:now-1000};
const lease=fn=>fn([]);
const makeRequest=({status=200,headers={},chunks=[Buffer.from("fixture")],complete=true,remoteAddress="1.1.1.1",fail=null}={})=>{
 const request=jest.fn((options,callback)=>{
  const req=new EventEmitter();
  req.destroy=jest.fn();
  req.end=()=>{
   queueMicrotask(()=>{
    if(fail==="request"){req.emit("error",Error("synthetic"));return;}
    const res=new EventEmitter();
    res.statusCode=status;res.headers=headers;res.socket={remoteAddress};res.complete=complete;
    res.destroy=jest.fn();
    callback(res);
    if(fail==="aborted"){res.emit("aborted");return;}
    for(const chunk of chunks)res.emit("data",chunk);
    res.emit("end");
   });
  };
  return req;
 });
 return request;
};
const call=(request,overrides={})=>retrieveMonitoringSource({context,withExclusiveLease:lease,persistReservation:async()=>true,clock:()=>now,request,...overrides});

test("reserve durably before pinned TLS GET; lease lasts through response",async()=>{
 const request=makeRequest({headers:{"content-type":"text/html","content-length":"7"}});
 let held=false;
 let persisted=false;
 const wrapped=jest.fn((opts,callback)=>{
  expect(held).toBe(true);expect(persisted).toBe(true);
  return request(opts,callback);
 });
 const out=await call(wrapped,{withExclusiveLease:async fn=>{held=true;try{return await fn([]);}finally{held=false;}},persistReservation:async row=>{expect(row.sourceId).toBe(sourceId);persisted=true;return true;}});
 expect(out).toMatchObject({kind:"http",status:200,rawDigest:createHash("sha256").update("fixture").digest("hex"),contentType:"text/html"});
 expect(out.body.toString()).toBe("fixture");
 const opts=request.mock.calls[0][0];
 expect(opts).toMatchObject({method:"GET",hostname:"boroughmarket.org.uk",servername:"boroughmarket.org.uk",port:443,agent:false,rejectUnauthorized:true,family:4});
 const lookup=jest.fn();
 opts.lookup(opts.hostname,{all:true},lookup);
 expect(lookup).toHaveBeenCalledWith(null,[{address:"1.1.1.1",family:4}]);
 opts.lookup("other.example",{},lookup);
 expect(lookup.mock.calls[1][0]).toBeInstanceOf(Error);
 expect(held).toBe(false);
});
test("disabled, missing controls, failed persistence and expired approval never send",async()=>{
 const request=makeRequest();
 expect((await call(request,{context:{...context,config:disabled}})).reason).toBe("disabled");
 expect((await call(request,{withExclusiveLease:null})).reason).toBe("missing-durable-controls");
 expect((await call(request,{persistReservation:async()=>false})).reason).toBe("reservation-write-failed");
 expect((await call(request,{persistReservation:async()=>{throw Error("synthetic");}})).reason).toBe("reservation-write-failed");
 const times=[now,now+60000];
 expect((await call(request,{clock:()=>times.shift()})).reason).toBe("reservation-no-longer-valid");
 expect(request).not.toHaveBeenCalled();
});
test("redirect, 304, throttled and not-found responses never trigger a second request",async()=>{
 for(const status of [301,304,404,429]){
  const request=makeRequest({status,headers:{location:"https://other.example/"},chunks:[]});
  const out=await call(request);
  expect(out).toMatchObject({kind:"http",status});
  expect(out.body).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
 }
});
test.each([
 [{remoteAddress:"127.0.0.1"},"network-error","peer-address-mismatch"],
 [{headers:{"content-encoding":"gzip"}},"invalid-response","unsupported-encoding-or-length"],
 [{headers:{"content-length":"2097153"}},"invalid-response","unsupported-encoding-or-length"],
 [{headers:{"content-length":"8"}},"invalid-response","incomplete-body"],
 [{complete:false},"invalid-response","incomplete-body"],
 [{chunks:[Buffer.alloc(2097153)]},"invalid-response","response-too-large"],
 [{fail:"aborted"},"network-error","response-aborted"],
 [{fail:"request"},"network-error","request-error"]
])("reject unsafe or incomplete response %p",async(options,kind,reason)=>{
 const out=await call(makeRequest(options));
 expect(out).toEqual({kind,reason});
 expect(out.body).toBeUndefined();
 const observed=classifyObservation({sourceId,consultedAt:"2026-12-23T12:00:00Z",targetYear:2027,result:out});
 expect(observed.observation.retrieval).toBe(kind);
 expect(observed.observation.editorialStatus).toBe("not-reviewed");
});
test("absolute deadline terminates a stalled request",async()=>{
 const request=jest.fn(()=>{
  const req=new EventEmitter();req.destroy=jest.fn();req.end=jest.fn();return req;
 });
 const short={...context,config:{...config,budget:{...config.budget,maxRunMinutes:1}},runStartedAt:now-59995};
 expect(await call(request,{context:short})).toEqual({kind:"timeout",reason:"absolute-deadline"});
 expect(request.mock.results[0].value.destroy).toHaveBeenCalled();
});
