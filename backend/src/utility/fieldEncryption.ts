import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import config from "../config";
import { AppError } from "./AppError";

// Application-level encryption for sensitive identifiers (birth registration
// number now; NID and bank account numbers later).
//
// - Values are encrypted with AES-256-GCM using a fresh 12-byte IV each time,
//   so the same number never produces the same ciphertext.
// - Stored format: "v1:<iv>:<tag>:<ciphertext>" (base64url parts). The version
//   prefix leaves room for key rotation without guessing the format.
// - A separate keyed HMAC ("lookup hash") of the normalized value allows exact
//   duplicate checks without decrypting or storing the plain number.
// - Both sub-keys are derived from DATA_ENCRYPTION_KEY with HKDF, so one secret
//   is configured but the encryption and lookup keys are never the same.

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

type FieldKeys = Readonly<{ encryption: Buffer; lookup: Buffer }>;

const deriveKeys = (masterKey: Buffer): FieldKeys => {
  if (masterKey.length !== 32) {
    throw new Error("The data encryption key must be 32 bytes");
  }
  const derive = (info: string) =>
    Buffer.from(hkdfSync("sha256", masterKey, Buffer.alloc(0), info, 32));
  return {
    encryption: derive("markajul/field-encryption/v1"),
    lookup: derive("markajul/lookup-hash/v1"),
  };
};

const decryptionFailed = () =>
  new AppError(500, "A protected value could not be read. Check the data encryption key.", {
    code: "FIELD_DECRYPTION_FAILED",
  });

const createFieldCipher = (masterKey: Buffer) => {
  const keys = deriveKeys(masterKey);

  const encrypt = (plainText: string): string => {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", keys.encryption, iv);
    const cipherText = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv, tag, cipherText]
      .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
      .join(":");
  };

  const decrypt = (stored: string): string => {
    const [version, iv, tag, cipherText, ...rest] = stored.split(":");
    if (version !== VERSION || !iv || !tag || cipherText === undefined || rest.length > 0) {
      throw decryptionFailed();
    }
    try {
      const ivBytes = Buffer.from(iv, "base64url");
      const tagBytes = Buffer.from(tag, "base64url");
      if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES) {
        throw decryptionFailed();
      }
      const decipher = createDecipheriv("aes-256-gcm", keys.encryption, ivBytes);
      decipher.setAuthTag(tagBytes);
      return Buffer.concat([
        decipher.update(Buffer.from(cipherText, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      // A wrong key or tampered value fails GCM authentication.
      throw decryptionFailed();
    }
  };

  // Keyed hash of an already-normalized value, scoped by purpose so the same
  // digits used as two different identifiers never share a hash.
  const lookupHash = (purpose: string, normalizedValue: string): string =>
    createHmac("sha256", keys.lookup).update(`${purpose}:${normalizedValue}`).digest("hex");

  return {
    encrypt,
    decrypt,
    decryptOrNull: (stored: string | null): string | null => (stored ? decrypt(stored) : null),
    lookupHash,
  };
};

type FieldCipher = ReturnType<typeof createFieldCipher>;

let defaultCipher: FieldCipher | null = null;

const getFieldCipher = (): FieldCipher => {
  defaultCipher ??= createFieldCipher(config.data_encryption_key);
  return defaultCipher;
};

// Shows only the last digits, for example "•••••••••••••2345".
const maskIdentifier = (value: string | null, visible = 4): string | null =>
  value ? `${"•".repeat(Math.max(0, value.length - visible))}${value.slice(-visible)}` : null;

export { createFieldCipher, getFieldCipher, maskIdentifier };
export type { FieldCipher };
