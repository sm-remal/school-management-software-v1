import { describe, expect, it } from "vitest";
import { checkPhotoFile } from "./student-photo";

describe("checkPhotoFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("accepts %s within the size limit", (type) => {
    expect(checkPhotoFile({ type, size: 500_000 })).toBeNull();
  });

  it.each(["image/svg+xml", "image/gif", "application/pdf", ""])("rejects %j", (type) => {
    expect(checkPhotoFile({ type, size: 1_000 })).toMatch(/JPG, PNG, or WebP/);
  });

  it("rejects files over 2 MB", () => {
    expect(checkPhotoFile({ type: "image/jpeg", size: 2_000_001 })).toMatch(/2 MB/);
  });
});
