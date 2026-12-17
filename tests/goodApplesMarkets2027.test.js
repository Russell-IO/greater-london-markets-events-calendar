import { getEventsForDate } from "../js/core/eventEngine.js";
import { calendarData } from "../js/data/2027/calendar.js";
const find=(key,name)=>getEventsForDate(new Date(key+"T12:00:00"),calendarData).filter(e=>e.name===name);
describe("Good Apples 2027 announced markets",()=>{
  test.each(["2027-03-06","2027-04-03","2027-05-01","2027-06-05","2027-07-03"])("Boston Manor %s",key=>{
    const entries=find(key,"Boston Manor Farmers Market");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({time:"09:30–14:30",location:"Walled Garden, Boston Manor Park, Brentford TW8 9JU (park visitor postcode)",link:"https://www.goodapples.london/markets"});
    expect(entries[0]).not.toHaveProperty("scheduleStatus");
  });
  test.each(["2027-02-27","2027-03-13","2027-03-27","2027-04-10","2027-04-24","2027-05-08","2027-05-22","2027-06-12","2027-06-26","2027-07-10","2027-07-24"])("Brentford Project %s",key=>{
    const entries=find(key,"The Brentford Project Market");
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({time:"09:30–15:00",location:"Bradshaw Yard and Workhouse Dock, The Brentford Project, Brentford",link:"https://www.goodapples.london/markets"});
    expect(entries[0]).not.toHaveProperty("scheduleStatus");
  });
  test("no later or assumed January editions",()=>{
    for(const key of ["2027-01-02","2027-02-06","2027-08-07"])expect(find(key,"Boston Manor Farmers Market")).toEqual([]);
    for(const key of ["2027-01-09","2027-02-13","2027-08-14"])expect(find(key,"The Brentford Project Market")).toEqual([]);
  });
  test.each(["2027-02-06","2027-02-07","2027-07-03","2027-07-04","2027-11-20","2027-11-21","2027-11-27"])("Local Makers %s visitor hours",key=>{
    const entries=find(key,"Local Makers Market");
    expect(entries).toHaveLength(1);
    expect(entries[0].time).toBe("11:00–16:00");
  });
});

test.each(["2027-04-03","2027-05-01","2027-06-05","2027-07-03","2027-08-07","2027-09-04"])("Local Makers disputed Corner Corner edition %s is not published",key=>{
 expect(find(key,"Local Makers Market").some(e=>e.location.includes("Corner Corner"))).toBe(false);
});
