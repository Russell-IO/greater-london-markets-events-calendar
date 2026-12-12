import {rehearsalCheckIdentity,assertRehearsalMarker} from "../scripts/ci/cutoverMergeRehearsalCheck.js";
const input={baseRef:"ops/cutover-merge-rehearsal",headRef:"ops/cutover-merge-drill-123-1-candidate",baseSha:"a".repeat(40),headSha:"b".repeat(40)};
const id=rehearsalCheckIdentity(input);
test("valid exact marker passes; invalid marker deterministically fails",()=>{
 expect(id.path).toBe(".cutover-merge-drill-123-1.txt");
 expect(()=>assertRehearsalMarker(id,"A\t"+id.path+"\n",id.marker)).not.toThrow();
 expect(()=>assertRehearsalMarker(id,"A\t"+id.path+"\n","Intentionally invalid\n")).toThrow("marker rejected");
});
test.each([{baseRef:"main"},{headRef:"other"},{headSha:"--help"},{headSha:input.baseSha}])("reject unexpected context %j",change=>{expect(()=>rehearsalCheckIdentity({...input,...change})).toThrow("Invalid");});
test.each(["","M\t.cutover-merge-drill-123-1.txt\n","A\t.cutover-merge-drill-123-1.txt\nM\tconfig/calendar.config.js\n"])("reject wrong diff %s",diff=>{expect(()=>assertRehearsalMarker(id,diff,id.marker)).toThrow("exactly");});
