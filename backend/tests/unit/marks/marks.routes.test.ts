import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/marks/marks.controller";
import router from "../../../src/modules/marks/marks.routes";

const sheet = "/branches/:branchId/exams/:examId/sheets/:sectionId/:subjectId";
const expected: Readonly<Record<string, string>> = {
  "GET /branches/:branchId/exams/:examId/sheets": "getMarksOverview",
  [`GET ${sheet}`]: "getMarkSheet",
  [`PUT ${sheet}`]: "saveMarkSheet",
  [`POST ${sheet}/submit`]: "submitMarkSheet",
  [`POST ${sheet}/lock`]: "lockMarkSheet",
  [`POST ${sheet}/return`]: "returnMarkSheet",
  [`POST ${sheet}/unlock`]: "unlockMarkSheet",
};

type Layer = {
  route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
};

describe("marks routes", () => {
  it("wire every route to exactly its own controller handler, last", () => {
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const key = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(key);
      const names = layer.route.stack
        .map((entry) => handlers.get(entry.handle))
        .filter((name): name is string => name !== undefined);
      assert.deepEqual(names, [expected[key]], `${key} handlers`);
      assert.equal(handlers.get(layer.route.stack.at(-1)?.handle), expected[key]);
    }
    assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
  });
});
