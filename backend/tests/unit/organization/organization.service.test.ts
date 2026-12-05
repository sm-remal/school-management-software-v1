import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { describe, it } from "vitest";
import * as controller from "../../../src/modules/organization/organization.controller";
import type {
  NewLogoFile,
  OrganizationRepository,
  OrganizationRow,
  StoredLogo,
} from "../../../src/modules/organization/organization.interface";
import router from "../../../src/modules/organization/organization.routes";
import { createOrganizationService } from "../../../src/modules/organization/organization.service";
import { updateOrganizationSchema } from "../../../src/modules/organization/organization.validation";
import type { FileStorage } from "../../../src/shared/storage/file-storage";
import type { PersistedAuditEvent } from "../../../src/utility/auditLog";

const context = { actorId: "u1", requestId: "r1", ipAddress: null, userAgent: null };
const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

const organization: OrganizationRow = {
  id: "org-1",
  name: "School Management System Education Family",
  legalName: null,
  email: null,
  phone: null,
  website: null,
  address: null,
  logoFileId: null,
};

const createService = (options: { failReplace?: boolean; logo?: StoredLogo } = {}) => {
  let row: OrganizationRow = { ...organization, logoFileId: options.logo?.id ?? null };
  const files = new Map<string, StoredLogo>(options.logo ? [[options.logo.id, options.logo]] : []);
  const written: string[] = [];
  const removed: string[] = [];
  const events: PersistedAuditEvent[] = [];
  const repository: OrganizationRepository = {
    find: async () => row,
    update: async (_id, data) => {
      row = { ...row, ...data } as OrganizationRow;
      return row;
    },
    findFile: async (id) => files.get(id) ?? null,
    replaceLogo: async (_id, file: NewLogoFile, previous) => {
      if (options.failReplace) throw new Error("db down");
      files.set(file.id, {
        id: file.id,
        relativePath: file.relativePath,
        mimeType: file.mimeType,
        status: "ACTIVE",
        checksum: file.checksum,
      });
      if (previous)
        files.set(previous, { ...(files.get(previous) as StoredLogo), status: "DELETED" });
      row = { ...row, logoFileId: file.id };
    },
    removeLogo: async (_id, previous) => {
      files.set(previous, { ...(files.get(previous) as StoredLogo), status: "DELETED" });
      row = { ...row, logoFileId: null };
    },
  };
  const storage: FileStorage = {
    write: async (path) => void written.push(path),
    remove: async (path) => void removed.push(path),
    open: async () => ({ stream: Readable.from([Buffer.from("x")]) as never, size: 1 }),
  };
  const service = createOrganizationService({
    repository,
    storage,
    processImage: async () => ({
      content: Buffer.from("webp"),
      mimeType: "image/webp",
      extension: "webp",
      width: 400,
      height: 200,
    }),
    audit: { repository: { create: async (event) => void events.push(event) } },
  });
  return { service, written, removed, events, row: () => row };
};

describe("organization profile", () => {
  it("reads and updates only the fields sent, with audit", async () => {
    const { service, events } = createService();
    assert.equal((await service.getProfile()).hasLogo, false);
    const updated = await service.updateProfile(
      { phone: "01700000000", address: "Mugda, Dhaka" },
      context,
    );
    assert.equal(updated.phone, "01700000000");
    assert.equal(updated.name, organization.name);
    assert.equal(events[0]?.action, "ORGANIZATION_UPDATED");
    const afterData = events[0]?.afterData as { changedFields: string[] } | undefined;
    assert.deepEqual(afterData?.changedFields, ["phone", "address"]);
    assert.equal(events[0]?.branchId, null);
  });

  it("validates the body", () => {
    const parse = (body: unknown) => updateOrganizationSchema.body.safeParse(body);
    assert.equal(parse({ website: "https://markajul.edu.bd" }).success, true);
    assert.equal(parse({ website: "markajul.edu.bd" }).success, false);
    assert.equal(parse({ email: "not-an-email" }).success, false);
    assert.equal(parse({}).success, false);
    assert.equal(parse({ name: "  " }).success, false);
  });
});

describe("organization logo", () => {
  it("adds, replaces and removes the logo in a safe order", async () => {
    const { service, written, removed, events } = createService();
    const added = await service.setLogo(
      { buffer: Buffer.from("png"), originalName: "logo.png" },
      context,
    );
    assert.equal(added.hasLogo, true);
    assert.match(written[0] ?? "", /^organization\/logo\/[0-9a-f-]+\.webp$/);
    assert.deepEqual(removed, []);

    const replaced = await service.setLogo(
      { buffer: Buffer.from("png2"), originalName: "logo2.png" },
      context,
    );
    assert.notEqual(replaced.logoVersion, added.logoVersion);
    assert.deepEqual(removed, [written[0]], "the old file is removed after the database change");

    await service.removeLogo(context);
    assert.deepEqual(removed, [written[0], written[1]]);
    assert.deepEqual(
      events.map((event) => event.action),
      ["ORGANIZATION_LOGO_ADDED", "ORGANIZATION_LOGO_REPLACED", "ORGANIZATION_LOGO_REMOVED"],
    );
    await assert.rejects(service.removeLogo(context), hasCode("ORGANIZATION_LOGO_NOT_FOUND"));
    await assert.rejects(service.openLogo(), hasCode("ORGANIZATION_LOGO_NOT_FOUND"));
  });

  it("drops the new file if the database change fails", async () => {
    const { service, written, removed } = createService({ failReplace: true });
    await assert.rejects(
      service.setLogo({ buffer: Buffer.from("png"), originalName: "logo.png" }, context),
    );
    assert.deepEqual(removed, written);
  });

  it("opens an active logo", async () => {
    const { service } = createService({
      logo: {
        id: "f1",
        relativePath: "organization/logo/f1.webp",
        mimeType: "image/webp",
        status: "ACTIVE",
        checksum: "abc",
      },
    });
    const opened = await service.openLogo();
    assert.equal(opened.mimeType, "image/webp");
    assert.equal(opened.etag, "abc");
  });

  it("requires a signed-in actor to upload", async () => {
    const { service } = createService();
    await assert.rejects(
      service.setLogo(
        { buffer: Buffer.from("png"), originalName: "l.png" },
        { ...context, actorId: null },
      ),
      hasCode("AUTHENTICATION_REQUIRED"),
    );
  });
});

describe("organization routes", () => {
  it("wire each route to its own controller handler, last", () => {
    const expected: Record<string, string> = {
      "GET /public": "getPublicOrganization",
      "GET /public/logo": "getLogo",
      "GET /": "getOrganization",
      "PATCH /": "updateOrganization",
      "GET /logo": "getLogo",
      "PUT /logo": "uploadLogo",
      "DELETE /logo": "removeLogo",
    };
    const handlers = new Map<unknown, string>(
      Object.entries(controller).map(([name, handler]) => [handler, name]),
    );
    type Layer = {
      route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] };
    };
    const seen: string[] = [];
    for (const layer of (router as unknown as { stack: Layer[] }).stack) {
      if (!layer.route) continue;
      const key = `${Object.keys(layer.route.methods)[0]?.toUpperCase()} ${layer.route.path}`;
      seen.push(key);
      const names = layer.route.stack.map((entry) => handlers.get(entry.handle)).filter(Boolean);
      assert.deepEqual(names, [expected[key]], key);
      assert.equal(handlers.get(layer.route.stack.at(-1)?.handle), expected[key]);
    }
    assert.deepEqual(seen.sort(), Object.keys(expected).sort());
  });

  it("serves the public routes without sign-in", () => {
    type Layer = { route?: { path: string; stack: { name: string }[] } };
    const publicRoutes = (router as unknown as { stack: Layer[] }).stack.filter((layer) =>
      layer.route?.path.startsWith("/public"),
    );
    assert.equal(publicRoutes.length, 2);
    for (const layer of publicRoutes) assert.equal(layer.route?.stack.length, 1);
  });
});
