import { describe, expect, it } from "vitest";
import { dayLabel, type MyRoutineEntry, routineGrid, weekday } from "./my-work.types";

const entry = (dayOfWeek: MyRoutineEntry["dayOfWeek"], periodNo: number, subjectName: string): MyRoutineEntry => ({
  dayOfWeek,
  periodNo,
  periodName: `P${periodNo}`,
  startTime: `0${7 + periodNo}:00`,
  endTime: `0${7 + periodNo}:45`,
  className: "Class 4",
  sectionName: "A",
  subjectName,
  subjectCode: subjectName.slice(0, 3).toUpperCase(),
  room: null,
});

describe("my routine grid", () => {
  it("lists used periods in order and only the days with classes, week order from Saturday", () => {
    const grid = routineGrid([entry("MONDAY", 2, "Maths"), entry("SATURDAY", 1, "English"), entry("MONDAY", 1, "Bangla")]);
    expect(grid.periods.map((period) => period.periodNo)).toEqual([1, 2]);
    expect(grid.days.map((day) => day.day)).toEqual(["SATURDAY", "MONDAY"]);
    expect(grid.days[0]?.cells.map((cell) => cell?.subjectName ?? null)).toEqual(["English", null]);
    expect(grid.days[1]?.cells.map((cell) => cell?.subjectName ?? null)).toEqual(["Bangla", "Maths"]);
  });

  it("is empty without classes", () => {
    expect(routineGrid([])).toEqual({ periods: [], days: [] });
  });

  it("labels days and dates", () => {
    expect(dayLabel("WEDNESDAY")).toBe("Wednesday");
    expect(weekday("2026-12-01")).toBe("Tue 1 Dec");
  });
});
