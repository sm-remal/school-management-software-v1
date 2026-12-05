import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "vitest";
import { loadConfig } from "../../../src/config";

const base = { ...process.env };

describe("storage configuration", () => {
  it("defaults to ./storage and 2 MB outside production", () => {
    const environment: NodeJS.ProcessEnv = { ...base, NODE_ENV: "development" };
    delete environment.STORAGE_ROOT;
    delete environment.UPLOAD_IMAGE_MAX_BYTES;
    delete environment.UPLOAD_DOCUMENT_MAX_BYTES;
    const config = loadConfig(environment);

    assert.equal(config.storage_root, path.resolve(process.cwd(), "storage"));
    assert.equal(config.upload_image_max_bytes, 2_000_000);
    assert.equal(config.upload_document_max_bytes, 10_000_000);
  });

  it("requires an absolute STORAGE_ROOT in production", () => {
    const environment: NodeJS.ProcessEnv = { ...base, NODE_ENV: "production" };
    delete environment.STORAGE_ROOT;
    assert.throws(() => loadConfig(environment), /STORAGE_ROOT is required in production/);
    assert.throws(
      () => loadConfig({ ...environment, STORAGE_ROOT: "storage" }),
      /STORAGE_ROOT must be an absolute path/,
    );

    const absolute = path.resolve("/srv/markajul/storage");
    assert.equal(loadConfig({ ...environment, STORAGE_ROOT: absolute }).storage_root, absolute);
  });

  it("bounds the upload size", () => {
    assert.throws(() => loadConfig({ ...base, UPLOAD_IMAGE_MAX_BYTES: "50000000" }));
    assert.equal(
      loadConfig({ ...base, UPLOAD_IMAGE_MAX_BYTES: "1500000" }).upload_image_max_bytes,
      1_500_000,
    );
  });
});
