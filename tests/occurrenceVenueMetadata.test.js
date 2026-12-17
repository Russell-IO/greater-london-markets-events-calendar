/** @jest-environment node */
import {calendarData} from "../js/data/2027/calendar.js";
import {eventCatalog} from "../js/data/eventCatalog.js";
import {buildOccurrenceIndex} from "../js/core/occurrenceIndex.js";
import {resolvedGeography,matchGeography,normaliseGeographyFilter} from "../js/core/geographyFilter.js";
import {matchAdmission} from "../js/core/admissionFilter.js";
import {validateEventData} from "../scripts/validation/eventData.js";
const expected = {
  "localMakers|2027-02-06": "E09000012",
  "localMakers|2027-02-07": "E09000012",
  "affordableArtFair|2027-03-03": "E09000032",
  "affordableArtFair|2027-03-04": "E09000032",
  "affordableArtFair|2027-03-05": "E09000032",
  "affordableArtFair|2027-03-06": "E09000032",
  "affordableArtFair|2027-03-07": "E09000032",
  "affordableArtFair|2027-05-05": "E09000007",
  "affordableArtFair|2027-05-06": "E09000007",
  "affordableArtFair|2027-05-07": "E09000007",
  "affordableArtFair|2027-05-08": "E09000007",
  "affordableArtFair|2027-05-09": "E09000007",
  "localMakers|2027-07-03": "E09000012",
  "localMakers|2027-07-04": "E09000012",
  "affordableArtFair|2027-10-13": "E09000032",
  "affordableArtFair|2027-10-14": "E09000032",
  "affordableArtFair|2027-10-15": "E09000032",
  "affordableArtFair|2027-10-16": "E09000032",
  "affordableArtFair|2027-10-17": "E09000032",
  "localMakers|2027-11-20": "E09000012",
  "localMakers|2027-11-21": "E09000012",
  "localMakers|2027-11-27": "E09000026"
};
test("variable venue series resolves geography for each dated occurrence",()=>{
 const index=buildOccurrenceIndex(calendarData);
 const rows=index.occurrences.filter(o=>["localMakers","affordableArtFair"].includes(o.eventId));
 expect(rows).toHaveLength(22);
 for(const o of rows){
  const boroughId=expected[o.eventId+"|"+o.date];
  expect(boroughId).toBeDefined();
  const point=o.eventId==="localMakers"&&boroughId==="E09000028"?{latitude:51.496206,longitude:-0.0471534}:null;
  expect(resolvedGeography(o.event)).toEqual({boroughId,point});
  if(o.eventId==="localMakers")expect(matchAdmission(o.event.admission).status).toBe("free");
  if(point)expect(matchGeography(o.event,normaliseGeographyFilter({boroughIds:[boroughId],radius:{origin:point,miles:0.25}})).matches).toBe(true);
  expect(matchGeography(o.event,normaliseGeographyFilter({boroughIds:[boroughId]})).matches).toBe(true);
  expect(resolvedGeography({...o.event,location:"Different venue"})).toEqual({boroughId:null,point:null});
 }
 for(const id of ["localMakers","affordableArtFair"])expect(resolvedGeography(eventCatalog[id]).boroughId).toBeNull();
 expect(validateEventData(eventCatalog,[calendarData]).errors).toEqual([]);
});
test("parade general admission and Deptford venue scope",()=>{
 expect(resolvedGeography(eventCatalog.londonParade).boroughId).toBe("E09000033");
 expect(matchAdmission(eventCatalog.londonParade.admission).status).toBe("free");
 expect(resolvedGeography(eventCatalog.secondFloorDeptford)).toEqual({boroughId:"E09000023",point:null});
});
