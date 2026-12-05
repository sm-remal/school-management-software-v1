import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { loadConfig } from "../../../src/config";
import { createFieldCipher, maskIdentifier } from "../../../src/utility/fieldEncryption";
import { optionalBirthRegistration } from "../../../src/utility/fieldSchemas";

const key = Buffer.alloc(32, 7);
const otherKey = Buffer.alloc(32, 9);
const number = "20191234567890123";

const hasCode = (code: string) => (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === code;

describe("field encryption", () => {
  it("round-trips a value and never stores it in plain text", () => {
    const cipher = createFieldCipher(key);
    const stored = cipher.encrypt(number);

    assert.match(stored, /^v1:[\w-]+:[\w-]+:[\w-]+$/);
    assert.equal(stored.includes(number), false);
    assert.equal(cipher.decrypt(stored), number);
  });

  it("uses a fresh IV, so the same number encrypts differently each time", () => {
    const cipher = createFieldCipher(key);
    assert.notEqual(cipher.encrypt(number), cipher.encrypt(number));
  });

  it("rejects a wrong key or a tampered value", () => {
    const stored = createFieldCipher(key).encrypt(number);
    assert.throws(
      () => createFieldCipher(otherKey).decrypt(stored),
      hasCode("FIELD_DECRYPTION_FAILED"),
    );

    const parts = stored.split(":");
    const tampered = [...parts.slice(0, 3), `${parts[3]?.slice(0, -2)}AA`].join(":");
    assert.throws(
      () => createFieldCipher(key).decrypt(tampered),
      hasCode("FIELD_DECRYPTION_FAILED"),
    );
    assert.throws(() => createFieldCipher(key).decrypt(number), hasCode("FIELD_DECRYPTION_FAILED"));
  });

  it("produces a stable, keyed, purpose-scoped lookup hash", () => {
    const cipher = createFieldCipher(key);
    const hash = cipher.lookupHash("birth-registration", number);

    assert.equal(hash, cipher.lookupHash("birth-registration", number));
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.notEqual(hash, cipher.lookupHash("national-id", number));
    assert.notEqual(hash, createFieldCipher(otherKey).lookupHash("birth-registration", number));
  });

  it("handles null and masks all but the last digits", () => {
    assert.equal(createFieldCipher(key).decryptOrNull(null), null);
    assert.equal(maskIdentifier(number), `${"•".repeat(13)}0123`);
    assert.equal(maskIdentifier(null), null);
  });

  it("requires a 32-byte key", () => {
    assert.throws(() => createFieldCipher(Buffer.alloc(16)));
  });
});

describe("birth registration validation", () => {
  it("accepts 17 digits, strips spaces and dashes, and clears on empty", () => {
    assert.equal(optionalBirthRegistration.parse("2019 1234-5678 90123"), number);
    assert.equal(optionalBirthRegistration.parse(""), null);
    assert.equal(optionalBirthRegistration.safeParse("1234567890123456").success, false);
    assert.equal(optionalBirthRegistration.safeParse("2019123456789012A").success, false);
  });
});

describe("encryption key configuration", () => {
  const base = { ...process.env };

  it("rejects a missing or wrong-length key without echoing it", () => {
    for (const value of [undefined, "short", Buffer.alloc(16).toString("base64")]) {
      const environment = { ...base };
      if (value === undefined) {
        delete environment.DATA_ENCRYPTION_KEY;
      } else {
        environment.DATA_ENCRYPTION_KEY = value;
      }
      assert.throws(
        () => loadConfig(environment),
        (error: Error) =>
          error.message.includes("DATA_ENCRYPTION_KEY") &&
          (value === undefined || !error.message.includes(value)),
      );
    }
  });

  it("decodes a valid key to 32 bytes", () => {
    const config = loadConfig({ ...base, DATA_ENCRYPTION_KEY: key.toString("base64") });
    assert.equal(config.data_encryption_key.length, 32);
  });
});
