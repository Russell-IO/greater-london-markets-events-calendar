/** @jest-environment node */
import {createMonitoringResendReceiptReader} from "../scripts/evidence/sourceMonitoringResendReceiptReader.js";
const providerId="abcd1234-abcd-4321-abcd-123456789abc";
const firstAttemptAt=Date.parse("2026-12-26T12:00:00Z"),latestAt=firstAttemptAt+1000;
const expected={from:"fixture@example.org",to:["review@example.org"],subject:"Review",text:"Immutable review payload"};
const body=JSON.stringify(expected);
const record={object:"email",id:providerId,...expected,created_at:new Date(firstAttemptAt+500).toISOString(),last_event:"delivered",html:null,cc:[],bcc:[],reply_to:[],scheduled_at:null};
function fixture(overrides={},status=200){
 const fetchImpl=jest.fn(async()=>new Response(JSON.stringify({...record,...overrides}),{status}));
 return {fetchImpl,read:createMonitoringResendReceiptReader({token:"fixture",fetchImpl})};
}
test("read-only provider lookup verifies exact message and returns no raw content",async()=>{
 const f=fixture(),result=await f.read({providerId,body,firstAttemptAt,latestAt});
 expect(result).toEqual({providerId,createdAt:firstAttemptAt+500,payloadProof:expect.stringMatching(/^[a-f0-9]{64}$/)});
 expect(f.fetchImpl.mock.calls[0][0]).toBe("https://api.resend.com/emails/"+providerId);
 expect(f.fetchImpl.mock.calls[0][1].method).toBe("GET");
 expect(f.fetchImpl.mock.calls[0][1]).not.toHaveProperty("body");
});
test.each([{text:"wrong"},{to:["other@example.org"]},{last_event:"scheduled"},{created_at:new Date(latestAt+1).toISOString()},{bcc:["extra@example.org"]}])("rejects mismatched provider record %p",async overrides=>{
 const f=fixture(overrides);
 await expect(f.read({providerId,body,firstAttemptAt,latestAt})).rejects.toThrow("Provider acceptance evidence mismatch");
});
test("missing provider record does not prove rejection",async()=>{
 const f=fixture({},404);
 await expect(f.read({providerId,body,firstAttemptAt,latestAt})).rejects.toThrow("Provider acceptance lookup unconfirmed");
 expect(f.fetchImpl).toHaveBeenCalledTimes(1);
});
