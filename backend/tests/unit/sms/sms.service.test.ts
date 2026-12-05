import assert from "node:assert/strict";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/sms/sms.controller";
import type {
  MessageEvent,
  NewMessage,
  SmsMessage,
  SmsProvider,
  SmsRepository,
  SmsTemplate,
} from "../../../src/modules/sms/sms.interface";
import router from "../../../src/modules/sms/sms.routes";
import { createSmsService } from "../../../src/modules/sms/sms.service";
import {
  inQuietHours,
  nextSendTime,
  normalizeMobile,
  renderTemplate,
  retryDelay,
  smsParts,
  unknownPlaceholders,
} from "../../../src/modules/sms/sms.text";
import { createSmsWorker } from "../../../src/modules/sms/sms.worker";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const BRANCH = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;
// 10:00 and 22:30 in Dhaka (UTC+6).
const DAY = new Date("2026-12-02T04:00:00.000Z");
const NIGHT = new Date("2026-12-02T16:30:00.000Z");

describe("SMS rules", () => {
  it("reads Bangladeshi mobile numbers", () => {
    assert.equal(normalizeMobile("01712-345 678"), "8801712345678");
    assert.equal(normalizeMobile("+8801912345678"), "8801912345678");
    assert.equal(normalizeMobile("8801312345678"), "8801312345678");
    assert.equal(normalizeMobile("01212345678"), null);
    assert.equal(normalizeMobile("0171234567"), null);
    assert.equal(normalizeMobile(null), null);
  });

  it("keeps quiet from 21:00 to 08:00 Dhaka and sends at 08:00", () => {
    assert.equal(inQuietHours(DAY), false);
    assert.equal(inQuietHours(NIGHT), true);
    assert.equal(inQuietHours(new Date("2026-12-02T01:59:00.000Z")), true);
    assert.equal(nextSendTime(DAY).toISOString(), DAY.toISOString());
    assert.equal(nextSendTime(NIGHT).toISOString(), "2026-12-03T02:00:00.000Z");
    assert.equal(
      nextSendTime(new Date("2026-12-02T20:00:00.000Z")).toISOString(),
      "2026-12-03T02:00:00.000Z",
    );
  });

  it("waits 5 then 30 minutes and stops after three tries", () => {
    assert.equal(retryDelay(1), 5 * 60 * 1000);
    assert.equal(retryDelay(2), 30 * 60 * 1000);
    assert.equal(retryDelay(3), null);
  });

  it("fills templates and checks their words", () => {
    assert.equal(
      renderTemplate("{schoolName}: {studentName} was absent, {date}.", {
        schoolName: "MF",
        studentName: "Rahim",
      }),
      "MF: Rahim was absent, .",
    );
    assert.deepEqual(unknownPlaceholders("ABSENCE", "{studentName} {amount} {schoolName} {foo}"), [
      "amount",
      "foo",
    ]);
    assert.deepEqual(unknownPlaceholders("FEE_RECEIPT", "{amount} {receiptNo}"), []);
  });

  it("counts SMS parts for plain and Unicode text", () => {
    assert.deepEqual(smsParts("a".repeat(160)), { characters: 160, parts: 1, unicode: false });
    assert.deepEqual(smsParts("a".repeat(161)), { characters: 161, parts: 2, unicode: false });
    assert.deepEqual(smsParts("আ".repeat(70)), { characters: 70, parts: 1, unicode: true });
    assert.deepEqual(smsParts("আ".repeat(71)), { characters: 71, parts: 2, unicode: true });
  });
});

const harness = (now = DAY) => {
  const templates = new Map<MessageEvent, SmsTemplate>([
    [
      "ABSENCE",
      {
        id: "t1",
        event: "ABSENCE",
        name: "Student absent",
        body: "{schoolName}: {studentName} absent {date}.",
        isActive: false,
      },
    ],
    [
      "FEE_RECEIPT",
      {
        id: "t2",
        event: "FEE_RECEIPT",
        name: "Fee received",
        body: "Got Tk {amount}.",
        isActive: true,
      },
    ],
  ]);
  const messages = new Map<string, SmsMessage>();
  const events: PersistedAuditEvent[] = [];
  let serial = 0;
  const set = (id: string, patch: Partial<SmsMessage>) => {
    const current = messages.get(id);
    if (current) messages.set(id, { ...current, ...patch });
  };
  const repository: SmsRepository = {
    listTemplates: async () => [...templates.values()],
    findTemplate: async (event) => templates.get(event) ?? null,
    updateTemplate: async (event, changes) => {
      const current = templates.get(event);
      if (!current) throw new Error("missing");
      const next = {
        ...current,
        ...(changes.body === undefined ? {} : { body: changes.body }),
        ...(changes.isActive === undefined ? {} : { isActive: changes.isActive }),
      };
      templates.set(event, next);
      return next;
    },
    create: async (message: NewMessage) => {
      const row: SmsMessage = {
        id: `m${++serial}`,
        branchId: message.branchId,
        event: message.event,
        recipientType: message.recipientType,
        recipientId: message.recipientId,
        recipient: message.recipient,
        body: message.body,
        status: message.status,
        provider: null,
        providerMessageId: null,
        attempts: 0,
        scheduledAt: message.scheduledAt,
        sentAt: null,
        lastError: message.lastError,
        relatedEntity: message.relatedEntity,
        relatedEntityId: message.relatedEntityId,
        createdAt: now,
        createdByName: null,
      };
      messages.set(row.id, row);
      return row;
    },
    find: async (id) => messages.get(id) ?? null,
    list: async (branchId) => {
      const items = [...messages.values()].filter((message) => message.branchId === branchId);
      return { items, total: items.length };
    },
    countByStatus: async () => ({}),
    retry: async (id, at) => {
      if (messages.get(id)?.status !== "FAILED") return false;
      set(id, { status: "QUEUED", attempts: 0, lastError: null, scheduledAt: at });
      return true;
    },
    cancel: async (id) => {
      if (messages.get(id)?.status !== "QUEUED") return false;
      set(id, { status: "CANCELLED" });
      return true;
    },
    dueIds: async (at) =>
      [...messages.values()]
        .filter((message) => message.status === "QUEUED" && (message.scheduledAt ?? at) <= at)
        .map((message) => message.id),
    claim: async (id, at) => {
      if (messages.get(id)?.status !== "QUEUED") return false;
      set(id, { status: "PROCESSING", scheduledAt: at });
      return true;
    },
    markSent: async (id, provider, providerMessageId, at) => {
      set(id, {
        status: "SENT",
        provider,
        providerMessageId,
        sentAt: at,
        attempts: (messages.get(id)?.attempts ?? 0) + 1,
      });
    },
    markFailed: async (id, error, retryAt) => {
      set(id, {
        status: retryAt ? "QUEUED" : "FAILED",
        lastError: error,
        scheduledAt: retryAt,
        attempts: (messages.get(id)?.attempts ?? 0) + 1,
      });
    },
    releaseStale: async () => 0,
    createMany: async (list) => {
      for (const message of list) await repository.create(message);
      const lastIds = [...messages.keys()].slice(-list.length);
      list.forEach((message, index) => {
        const id = lastIds[index];
        if (id && message.campaignId) campaignOf.set(id, message.campaignId);
      });
      return list.length;
    },
    cancelRelated: async (event, entity, ids) => {
      let count = 0;
      for (const message of messages.values()) {
        if (
          message.event === event &&
          message.status === "QUEUED" &&
          message.relatedEntity === entity &&
          ids.includes(message.relatedEntityId ?? "")
        ) {
          set(message.id, { status: "CANCELLED" });
          count += 1;
        }
      }
      return count;
    },
    bulkRecipients: async (_branchId, audience) => [
      ...(audience.guardians
        ? [
            { recipientType: "GUARDIAN" as const, recipientId: "g1", phone: "01712345678" },
            // A sibling with the same guardian number.
            { recipientType: "GUARDIAN" as const, recipientId: "g1", phone: "+8801712345678" },
            { recipientType: "GUARDIAN" as const, recipientId: "g2", phone: null },
          ]
        : []),
      ...(audience.teachers
        ? [{ recipientType: "EMPLOYEE" as const, recipientId: "e1", phone: "01812345678" }]
        : []),
    ],
    createCampaign: async () => {
      campaigns.push("c1");
      return "c1";
    },
    listCampaigns: async () => [],
    findCampaignBranch: async (id) => (campaigns.includes(id) ? BRANCH : null),
    cancelCampaign: async (id) => {
      let count = 0;
      for (const [messageId, campaignId] of campaignOf) {
        if (campaignId === id && messages.get(messageId)?.status === "QUEUED") {
          set(messageId, { status: "CANCELLED" });
          count += 1;
        }
      }
      return count;
    },
  };
  const campaigns: string[] = [];
  const campaignOf = new Map<string, string>();
  const service = createSmsService({
    repository,
    audit: { repository: { create: async (event) => void events.push(event) } },
    now: () => now,
    provider: "test",
    namesFor: async () => ({ schoolName: "MF", branchName: "Mugda" }),
    duesFor: async () => [
      {
        studentId: "s1",
        name: "Rahim",
        className: "Class 5",
        guardianPhone: "01712345678",
        due: 1500,
      },
      { studentId: "s2", name: "Karim", className: "Class 6", guardianPhone: null, due: 700.5 },
    ],
  });
  return { service, repository, templates, messages, events };
};

describe("queueing many, dues reminders and Bulk SMS", () => {
  it("queues many at once after a delay and cancels by record", async () => {
    const { service, templates, messages } = harness();
    const absence = templates.get("ABSENCE");
    if (absence) templates.set("ABSENCE", { ...absence, isActive: true });
    const request = (studentId: string, phone: string | null) => ({
      branchId: BRANCH,
      recipientType: "GUARDIAN" as const,
      recipientId: null,
      phone,
      values: { schoolName: "MF", studentName: studentId, date: "2026-12-02" },
      relatedEntity: "StudentAttendance",
      relatedEntityId: `${studentId}:2026-12-02`,
      createdById: null,
    });
    const result = await service.queueMany(
      "ABSENCE",
      [request("Rahim", "01712345678"), request("Karim", "123")],
      30 * 60 * 1000,
    );
    assert.deepEqual(result, { made: 2, withoutNumber: 1 });
    const queued = [...messages.values()].find((message) => message.status === "QUEUED");
    assert.equal(queued?.body, "MF: Rahim absent 2026-12-02.");
    assert.equal(queued?.scheduledAt?.toISOString(), "2026-12-02T04:30:00.000Z");
    assert.equal(
      await service.cancelRelated("ABSENCE", "StudentAttendance", ["Rahim:2026-12-02"]),
      1,
    );
    assert.equal(await service.queueMany("NOTICE", [request("x", "01712345678")]), null);
  });

  it("counts dues reminders first and refuses while the message is off", async () => {
    const { service, templates, messages, events } = harness();
    await assert.rejects(
      service.duesReminders(BRANCH, {}, false, context),
      hasCode("SMS_EVENT_OFF"),
    );
    templates.set("DUES_REMINDER", {
      id: "t3",
      event: "DUES_REMINDER",
      name: "Fee dues reminder",
      body: "{schoolName}: {studentName} owes Tk {amount} on {date}.",
      isActive: true,
    });
    const preview = await service.duesReminders(BRANCH, {}, false, context);
    assert.deepEqual(preview, {
      students: 2,
      withNumber: 1,
      withoutNumber: 1,
      totalDue: 2200.5,
      sample: "MF: Rahim owes Tk 1500 on 2026-12-02.",
      queued: 0,
    });
    assert.equal(messages.size, 0);
    const sent = await service.duesReminders(BRANCH, {}, true, context);
    assert.equal(sent.queued, 1);
    assert.equal(messages.size, 2);
    assert.equal(events.at(-1)?.action, "SMS_DUES_REMINDERS_QUEUED");
  });

  it("sends a Bulk SMS once per valid number and cancels what still waits", async () => {
    const { service, messages, events } = harness();
    const audience = {
      guardians: true,
      classIds: [],
      sectionIds: [],
      teachers: true,
      staff: false,
    };
    const preview = await service.bulkPreview(
      BRANCH,
      audience,
      "{schoolName}: School is closed tomorrow.",
    );
    assert.equal(preview.people, 4);
    assert.equal(preview.withoutNumber, 1);
    assert.equal(preview.duplicates, 1);
    assert.equal(preview.numbers, 2);
    assert.equal(preview.text, "MF: School is closed tomorrow.");
    assert.equal(preview.totalParts, 2);

    await assert.rejects(
      service.bulkSend(BRANCH, { audience, body: "{studentName} is off", name: null }, context),
      hasCode("SMS_TEMPLATE_PLACEHOLDER"),
    );
    await assert.rejects(
      service.bulkSend(BRANCH, { audience, body: "{schoolName}: ", name: null }, context),
      hasCode("SMS_BULK_NO_TEXT"),
    );
    await assert.rejects(
      service.bulkPreview(BRANCH, { ...audience, guardians: false, teachers: false }, "x"),
      hasCode("SMS_BULK_NO_AUDIENCE"),
    );
    const sent = await service.bulkSend(
      BRANCH,
      { audience, body: "{schoolName}: Closed tomorrow.", name: null },
      context,
    );
    assert.equal(sent.queued, 2);
    assert.deepEqual(
      [...messages.values()].map((message) => [message.event, message.recipient, message.body]),
      [
        ["BULK", "8801712345678", "MF: Closed tomorrow."],
        ["BULK", "8801812345678", "MF: Closed tomorrow."],
      ],
    );
    assert.equal(events.at(-1)?.action, "SMS_BULK_QUEUED");
    assert.deepEqual(await service.cancelCampaign(BRANCH, "c1", context), { cancelled: 2 });
    await assert.rejects(
      service.cancelCampaign(OTHER, "c1", context),
      hasCode("SMS_CAMPAIGN_NOT_FOUND"),
    );
  });
});

describe("SMS service", () => {
  it("queues an automatic message only when its template is on", async () => {
    const { service, messages } = harness();
    const request = {
      branchId: BRANCH,
      recipientType: "GUARDIAN" as const,
      recipientId: "g1",
      phone: "01712345678",
      values: { schoolName: "MF", studentName: "Rahim", date: "2026-12-02" },
      relatedEntity: "StudentAttendance",
      relatedEntityId: "a1",
      createdById: null,
    };
    assert.equal(await service.queue("ABSENCE", request), null);
    assert.equal(messages.size, 0);
    const receipt = await service.queue("FEE_RECEIPT", { ...request, values: { amount: 500 } });
    assert.equal(receipt?.status, "QUEUED");
    assert.equal(receipt?.recipient, "8801712345678");
    assert.equal(receipt?.body, "Got Tk 500.");
    const noNumber = await service.queue("FEE_RECEIPT", { ...request, phone: "12345" });
    assert.equal(noNumber?.status, "FAILED");
    assert.equal(noNumber?.lastError, "No valid mobile number");
  });

  it("holds a message made at night until 08:00", async () => {
    const { service } = harness(NIGHT);
    const message = await service.sendTest(BRANCH, "01712345678", "Hello", context);
    assert.equal(message.scheduledAt, "2026-12-03T02:00:00.000Z");
  });

  it("changes templates, refusing unknown words, and audits it", async () => {
    const { service, events } = harness();
    await assert.rejects(
      service.updateTemplate("ABSENCE", { body: "{studentName} owes {amount}" }, context),
      hasCode("SMS_TEMPLATE_PLACEHOLDER"),
    );
    const saved = await service.updateTemplate("ABSENCE", { isActive: true }, context);
    assert.equal(saved.isActive, true);
    assert.ok(saved.placeholders.includes("studentName"));
    assert.equal(events.at(-1)?.action, "SMS_TEMPLATE_UPDATED");
    await assert.rejects(
      service.updateTemplate("TEST", { isActive: true }, context),
      hasCode("SMS_TEMPLATE_NOT_FOUND"),
    );
  });

  it("sends a test, refuses bad numbers, and retries or cancels within the branch", async () => {
    const { service, messages, events } = harness();
    await assert.rejects(
      service.sendTest(BRANCH, "12345", "Hi", context),
      hasCode("SMS_PHONE_INVALID"),
    );
    const test = await service.sendTest(BRANCH, "01712345678", "Hi", context);
    assert.equal(test.event, "TEST");
    assert.equal(events.at(-1)?.action, "SMS_TEST_QUEUED");
    await assert.rejects(service.cancel(OTHER, test.id, context), hasCode("SMS_MESSAGE_NOT_FOUND"));
    await assert.rejects(service.retry(BRANCH, test.id, context), hasCode("SMS_NOT_FAILED"));
    const cancelled = await service.cancel(BRANCH, test.id, context);
    assert.equal(cancelled.status, "CANCELLED");
    await assert.rejects(service.cancel(BRANCH, test.id, context), hasCode("SMS_NOT_QUEUED"));

    const failed = await service.sendTest(BRANCH, "01812345678", "Again", context);
    const stored = messages.get(failed.id);
    if (stored)
      messages.set(failed.id, {
        ...stored,
        status: "FAILED",
        attempts: 3,
        lastError: "Provider down",
      });
    const retried = await service.retry(BRANCH, failed.id, context);
    assert.equal(retried.status, "QUEUED");
    assert.equal(retried.attempts, 0);
  });
});

describe("SMS worker", () => {
  it("sends due messages and tries a failure again, then gives up", async () => {
    let clock = DAY;
    const { service, repository, messages } = harness();
    await service.sendTest(BRANCH, "01712345678", "One", context);
    const failing = await service.sendTest(BRANCH, "01812345678", "Two", context);
    const provider: SmsProvider = {
      name: "fake",
      send: async (to) => {
        if (to === "8801812345678") throw new Error("Provider down");
        return { providerMessageId: "p1" };
      },
    };
    const worker = createSmsWorker({ repository, provider, now: () => clock });

    assert.deepEqual(await worker.runOnce(), { sent: 1, failed: 1, skipped: null });
    assert.equal(messages.get("m1")?.status, "SENT");
    assert.equal(messages.get("m1")?.providerMessageId, "p1");
    assert.equal(messages.get(failing.id)?.status, "QUEUED");
    assert.equal(messages.get(failing.id)?.scheduledAt?.toISOString(), "2026-12-02T04:05:00.000Z");

    // Not due yet.
    assert.deepEqual(await worker.runOnce(), { sent: 0, failed: 0, skipped: null });
    clock = new Date("2026-12-02T04:06:00.000Z");
    await worker.runOnce();
    assert.equal(messages.get(failing.id)?.scheduledAt?.toISOString(), "2026-12-02T04:36:00.000Z");
    clock = new Date("2026-12-02T04:40:00.000Z");
    await worker.runOnce();
    assert.equal(messages.get(failing.id)?.status, "FAILED");
    assert.equal(messages.get(failing.id)?.attempts, 3);
    assert.equal(messages.get(failing.id)?.lastError, "Provider down");
  });

  it("sends nothing in quiet hours", async () => {
    const { service, repository } = harness();
    await service.sendTest(BRANCH, "01712345678", "One", context);
    const worker = createSmsWorker({
      repository,
      provider: { name: "fake", send: async () => ({ providerMessageId: "x" }) },
      now: () => NIGHT,
    });
    assert.deepEqual(await worker.runOnce(), { sent: 0, failed: 0, skipped: "quiet" });
  });
});

describe("routes", () => {
  it("wires every route to exactly its own controller handler", () => {
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const expected: Record<string, string> = {
      "GET /templates": "listTemplates",
      "PATCH /templates/:event": "updateTemplate",
      "GET /branches/:branchId/status": "getStatus",
      "GET /branches/:branchId/messages": "listMessages",
      "POST /branches/:branchId/test": "sendTest",
      "POST /branches/:branchId/messages/:messageId/retry": "retryMessage",
      "POST /branches/:branchId/messages/:messageId/cancel": "cancelMessage",
      "POST /branches/:branchId/dues-reminders": "sendDuesReminders",
      "GET /branches/:branchId/bulk": "listCampaigns",
      "POST /branches/:branchId/bulk/preview": "previewBulk",
      "POST /branches/:branchId/bulk": "sendBulk",
      "POST /branches/:branchId/bulk/:campaignId/cancel": "cancelCampaign",
    };
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const routeKey = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(routeKey);
      const names = layer.route.stack
        .map((entry) => handlers.get(entry.handle))
        .filter((name): name is string => name !== undefined);
      assert.deepEqual(names, [expected[routeKey]], routeKey);
    }
    assert.deepEqual([...seen].sort(), Object.keys(expected).sort());
  });
});
