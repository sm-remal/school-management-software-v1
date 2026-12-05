import { describe, expect, it } from "vitest";
import { initialQuery } from "./verification.types";
import { qrSvg, siteUrl, verifyLink } from "./verify-link";

describe("QR links to the public check", () => {
  it("prints nothing until a public address is set", async () => {
    expect(siteUrl(undefined)).toBeNull();
    expect(siteUrl("  ")).toBeNull();
    expect(siteUrl("not a url")).toBeNull();
    expect(siteUrl("ftp://example.edu.bd")).toBeNull();
    expect(verifyLink({ code: "APZ2GYAZ" }, null)).toBeNull();
    expect(await qrSvg(null)).toBeNull();
  });

  it("builds the /verify link from the address", () => {
    expect(siteUrl("https://example.edu.bd/")).toBe("https://example.edu.bd");
    expect(siteUrl("https://example.edu.bd/erp//")).toBe("https://example.edu.bd/erp");
    expect(verifyLink({ code: "APZ2GYAZ" }, "https://example.edu.bd")).toBe(
      "https://example.edu.bd/verify?code=APZ2GYAZ",
    );
    expect(verifyLink({ number: "IDC-2026-0001", id: "MUGDA-26-0001" }, "https://example.edu.bd")).toBe(
      "https://example.edu.bd/verify?number=IDC-2026-0001&id=MUGDA-26-0001",
    );
  });

  it("draws the QR code as SVG", async () => {
    const svg = await qrSvg("https://example.edu.bd/verify?code=APZ2GYAZ");
    expect(svg).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
  });

  it("reads the check a QR link asks for", () => {
    expect(initialQuery({ code: " APZ2GYAZ " })).toEqual({ code: "APZ2GYAZ" });
    expect(initialQuery({ number: "TC-2026-0001", id: "MUGDA-26-0001" })).toEqual({
      number: "TC-2026-0001",
      id: "MUGDA-26-0001",
    });
    expect(initialQuery({ number: "TC-2026-0001" })).toBeNull();
    expect(initialQuery({ code: ["a", "b"] })).toBeNull();
  });
});
