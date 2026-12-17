import { getNormalScheduleEvents } from "../js/core/eventEngine.js";
import { calendarData } from "../js/data/2027/calendar.js";
const find=(key,name)=>getNormalScheduleEvents(new Date(key+"T12:00:00"),calendarData).find(e=>e.name===name);
describe("partial market hold resolution",()=>{
  test("Acton dedicated timetable and conservative winter boundaries",()=>{
    for (const date of ["2027-01-20","2027-01-23","2027-01-26"]) expect(find(date,"Acton Market")).toBeUndefined();
    for (const date of ["2027-01-27","2027-01-28","2027-01-29","2027-01-30"]) expect(find(date,"Acton Market").time).toBe("10:00–16:30");
    expect(find("2027-01-31","Acton Market")).toBeUndefined();
    expect(find("2027-02-03","Acton Market").time).toBe("10:00–16:30");
    expect(find("2027-02-06","Acton Market").time).toBe("10:00–16:30");
    expect(find("2027-02-07","Acton Market")).toBeUndefined();
    expect(find("2027-12-18","Acton Market")).toBeDefined();
    expect(find("2027-12-22","Acton Market")).toBeUndefined();
  });
  test("Canopy full market and street-food-only editions do not overlap",()=>{
    expect(find("2027-02-03","Canopy Market — street food only").time).toBe("12:00–19:00");
    expect(find("2027-02-04","Canopy Market — street food only").time).toBe("12:00–20:00");
    expect(find("2027-02-04","Canopy Market — full market")).toBeUndefined();
    expect(find("2027-02-05","Canopy Market — full market").time).toBe("12:00–20:00");
    expect(find("2027-02-06","Canopy Market — full market").time).toBe("11:00–18:00");
    expect(find("2027-02-07","Canopy Market — full market").time).toBe("11:00–18:00");
    expect(find("2027-02-06","Canopy Market — street food only")).toBeUndefined();
    expect(find("2027-05-03","Canopy Market — full market")).toBeUndefined();
  });
  test("Seven Sisters Sunday, projected bank holiday hours and withheld festive dates",()=>{
    expect(find("2027-02-01","Seven Sisters Market").time).toBe("09:00–20:00");
    expect(find("2027-02-07","Seven Sisters Market").time).toBe("10:00–16:00");
    expect(find("2027-05-03","Seven Sisters Market")).toMatchObject({time:"10:00–16:00",scheduleStatus:"normal"});
    expect(find("2027-12-27","Seven Sisters Market")).toBeUndefined();
  });
  test("Capital Carboot door admission and withheld Saturday or holiday editions",()=>{
    expect(find("2027-02-07","Capital Carboot Sale — Sunday").time).toBe("10:15–14:30");
    expect(find("2027-02-06","Capital Carboot Sale — Sunday")).toBeUndefined();
    for(const key of ["2027-01-03","2027-03-28","2027-08-29","2027-12-26"])expect(find(key,"Capital Carboot Sale — Sunday")).toBeUndefined();
    for(const key of ["2027-01-10","2027-12-05"])expect(find(key,"Capital Carboot Sale — Sunday")).toMatchObject({time:"10:15–14:30",scheduleStatus:"normal"});
  });
});
