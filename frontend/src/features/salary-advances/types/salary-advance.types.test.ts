import { describe, expect, it } from "vitest";
import { type GiveForm, giveInput, heavyShare, monthAfter, monthLabel } from "./salary-advance.types";

const form: GiveForm = {
  employeeId: "e1",
  amount: "12000",
  givenOn: "2027-12-10",
  method: "CASH",
  reference: " ",
  reason: " Family need ",
  instalmentCount: "4",
  firstMonth: "2028-01",
};

describe("salary advance helpers", () => {
  it("labels months and finds the month after a date", () => {
    expect(monthLabel("2027-03")).toBe("Mar 2027");
    expect(monthAfter("2027-12-10")).toBe("2028-01");
    expect(monthAfter("2027-02-28")).toBe("2027-03");
    expect(heavyShare(50)).toBe(false);
    expect(heavyShare(50.1)).toBe(true);
  });

  it("turns the form into the API body or the first problem", () => {
    expect(giveInput(form)).toEqual({
      input: {
        employeeId: "e1",
        amount: 12000,
        givenOn: "2027-12-10",
        method: "CASH",
        reference: null,
        reason: "Family need",
        instalmentCount: 4,
        firstMonth: "2028-01",
      },
      problem: null,
    });
    expect(giveInput({ ...form, employeeId: "" }).problem).toMatch(/employee/);
    expect(giveInput({ ...form, amount: "12.345" }).problem).toMatch(/amount/);
    expect(giveInput({ ...form, instalmentCount: "37" }).problem).toMatch(/1 to 36/);
    expect(giveInput({ ...form, reason: "ok" }).problem).toMatch(/reason/);
  });
});
