import { describe, expect, it } from "vitest";
import { periodFormSchema } from "./period-management";

const values = {
  name: "1st period",
  periodNo: "1",
  startTime: "08:00",
  endTime: "08:45",
  isBreak: false,
};

describe("periodFormSchema", () => {
  it("accepts a valid period", () => {
    expect(periodFormSchema.safeParse(values).success).toBe(true);
  });

  it("requires the end time to be after the start time", () => {
    const result = periodFormSchema.safeParse({ ...values, endTime: "07:30" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["endTime"]);
  });

  it.each(["0", "51", "1.5", ""])("rejects period number %j", (periodNo) => {
    expect(periodFormSchema.safeParse({ ...values, periodNo }).success).toBe(false);
  });
});
