import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/exams/exam.controller";
import router from "../../../src/modules/exams/exam.routes";

// Each exam route must end in exactly one controller handler, the right one.
// (A bad edit once put extra handlers on some routes; the service tests
// could not see it.)
const expected: Readonly<Record<string, string>> = {
  "GET /branches/:branchId/semesters": "listSemesters",
  "POST /branches/:branchId/semesters": "createSemester",
  "POST /branches/:branchId/semesters/standard": "createStandardSemesters",
  "PATCH /branches/:branchId/semesters/:semesterId": "updateSemester",
  "DELETE /branches/:branchId/semesters/:semesterId": "deleteSemester",
  "GET /branches/:branchId/types": "listExamTypes",
  "POST /branches/:branchId/types": "createExamType",
  "PATCH /branches/:branchId/types/:examTypeId": "updateExamType",
  "GET /branches/:branchId": "listExams",
  "POST /branches/:branchId": "createExams",
  "GET /branches/:branchId/:examId": "getExam",
  "PATCH /branches/:branchId/:examId": "updateExam",
  "POST /branches/:branchId/:examId/status": "changeExamStatus",
  "DELETE /branches/:branchId/:examId": "deleteExam",
  "GET /branches/:branchId/:examId/subjects": "listExamSubjects",
  "POST /branches/:branchId/:examId/subjects": "addExamSubject",
  "POST /branches/:branchId/:examId/subjects/all": "addAllExamSubjects",
  "PATCH /branches/:branchId/:examId/subjects/:examSubjectId": "updateExamSubject",
  "DELETE /branches/:branchId/:examId/subjects/:examSubjectId": "removeExamSubject",
  "GET /grading-scales": "listGradingScales",
  "POST /grading-scales": "createGradingScale",
  "PATCH /grading-scales/:scaleId": "updateGradingScale",
  "DELETE /grading-scales/:scaleId": "deleteGradingScale",
};

type Layer = {
  route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
};

describe("exam routes", () => {
  it("wire every route to exactly its own controller handler, last", () => {
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const method = Object.keys(layer.route.methods)[0]?.toUpperCase();
      const key = `${method} ${layer.route.path}`;
      seen.push(key);
      const names = layer.route.stack
        .map((entry) => handlers.get(entry.handle))
        .filter((name): name is string => name !== undefined);
      assert.deepEqual(names, [expected[key]], `${key} handlers`);
      assert.equal(
        handlers.get(layer.route.stack.at(-1)?.handle),
        expected[key],
        `${key} ends with its controller`,
      );
    }
    assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
  });
});
