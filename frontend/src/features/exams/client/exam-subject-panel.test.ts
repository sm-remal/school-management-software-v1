import { describe, expect, it } from "vitest";
import type { ExamSubject } from "../types/exam.types";
import { defaultPassMarks, marksLabel, timeLabel } from "../types/exam.types";
import { changesFrom, formFrom, problemOf } from "./exam-subject-panel";

const subject: ExamSubject = {
  id: "es-1",
  examId: "e-1",
  subjectId: "s-1",
  subject: { id: "s-1", name: "Bangla", code: "BAN" },
  role: "COMPULSORY",
  examDate: "2027-02-07",
  startTime: "10:00",
  endTime: "13:00",
  room: null,
  cqFullMarks: 70,
  mcqFullMarks: 30,
  fullMarks: 100,
  passMarks: 33,
};

describe("exam subject helpers", () => {
  it("labels marks, pass marks and times", () => {
    expect(marksLabel(70, 30)).toBe("CQ 70 + MCQ 30 = 100");
    expect(marksLabel(100, null)).toBe("CQ 100");
    expect(defaultPassMarks(100)).toBe(33);
    expect(defaultPassMarks(50)).toBe(17);
    expect(timeLabel(null, null)).toBe("Time not set");
  });

  it("starts a new subject at CQ 100 with pass marks 33", () => {
    const form = formFrom(null);
    expect([form.cq, form.mcq, form.pass]).toEqual(["100", "", "33"]);
  });

  it("explains what is wrong before saving", () => {
    const form = formFrom(subject);
    expect(problemOf(form, false)).toBeNull();
    expect(problemOf({ ...form, pass: "120" }, false)).toBe("Pass marks must be from 0 to 100.");
    expect(problemOf({ ...form, endTime: "" }, false)).toBe("Give both the start and the end time, or neither.");
    expect(problemOf({ ...formFrom(null) }, true)).toBe("Choose a subject.");
  });

  it("sends only the changed fields, and both times together", () => {
    const form = formFrom(subject);
    expect(changesFrom(subject, { ...form, room: "Hall 1" })).toEqual({ room: "Hall 1" });
    expect(changesFrom(subject, { ...form, endTime: "12:30" })).toEqual({ startTime: "10:00", endTime: "12:30" });
    expect(changesFrom(subject, form)).toEqual({});
  });
});
