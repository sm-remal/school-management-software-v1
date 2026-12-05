import { describe, expect, it } from "vitest";
import { changesFrom, formFrom, formProblem, type OrganizationProfile } from "./organization.types";

const profile: OrganizationProfile = {
  id: "o1",
  name: "School Management System Education Family",
  legalName: null,
  email: "info@example.org",
  phone: null,
  website: null,
  address: "Mugda, Dhaka",
  hasLogo: false,
  logoVersion: null,
};

describe("organization form", () => {
  it("fills the form and sends only changed fields", () => {
    const form = formFrom(profile);
    expect(form.legalName).toBe("");
    expect(changesFrom(profile, form)).toEqual({});
    expect(changesFrom(profile, { ...form, phone: " 01700000000 ", address: "" })).toEqual({
      phone: "01700000000",
      address: null,
    });
  });

  it("checks the name, email and website", () => {
    const form = formFrom(profile);
    expect(formProblem(form)).toBeNull();
    expect(formProblem({ ...form, name: " " })).toMatch(/name/);
    expect(formProblem({ ...form, email: "nope" })).toMatch(/email/);
    expect(formProblem({ ...form, website: "example.org" })).toMatch(/http/);
    expect(formProblem({ ...form, website: "https://example.org" })).toBeNull();
  });
});
