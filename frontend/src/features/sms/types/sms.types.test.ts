import { describe, expect, it } from "vitest";
import { counted, hasOwnWords, partsText, smsParts, unknownWords, waitingOf } from "./sms.types";

describe("SMS helpers", () => {
  it("counts parts like the server", () => {
    expect(smsParts("")).toEqual({ characters: 0, parts: 0, unicode: false });
    expect(smsParts("a".repeat(160)).parts).toBe(1);
    expect(smsParts("a".repeat(307)).parts).toBe(3);
    expect(smsParts("আজ").unicode).toBe(true);
    expect(partsText(smsParts("hello"))).toBe("5 characters · 1 SMS");
    expect(partsText(smsParts("আজ"))).toBe("2 characters · 1 SMS (Bangla/Unicode)");
  });

  it("counts with the right word and spots a text with nothing of its own", () => {
    expect(counted(1, "number")).toBe("1 number");
    expect(counted(2, "number")).toBe("2 numbers");
    expect(counted(1, "person", "people")).toBe("1 person");
    expect(counted(3, "person", "people")).toBe("3 people");
    expect(hasOwnWords("{schoolName}: ")).toBe(false);
    expect(hasOwnWords("{schoolName} ({branchName}):")).toBe(false);
    expect(hasOwnWords("{schoolName}: Closed tomorrow.")).toBe(true);
    expect(hasOwnWords("{schoolName}: আগামীকাল ছুটি")).toBe(true);
    expect(waitingOf({ QUEUED: 2, PROCESSING: 1, SENT: 5 })).toBe(3);
  });

  it("finds words a template cannot fill", () => {
    expect(unknownWords("{studentName} {amount} {amount}", ["studentName", "schoolName"])).toEqual(["amount"]);
    expect(unknownWords("No words", [])).toEqual([]);
  });
});
