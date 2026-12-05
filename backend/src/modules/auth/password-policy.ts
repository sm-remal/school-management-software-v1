import { z } from "zod";

// Password rules shared by "change my password", admin-set temporary passwords,
// and resets. Following NIST SP 800-63B: length matters, composition rules
// ("one symbol, one capital") do not; known-weak and personal passwords are refused.

const MIN_LENGTH = 10;
// bcrypt only uses the first 72 bytes; longer input would silently be truncated.
const MAX_BYTES = 72;

const commonPasswords = new Set([
  "password",
  "password1",
  "password12",
  "password123",
  "password1234",
  "1234567890",
  "12345678910",
  "0123456789",
  "qwertyuiop",
  "qwerty1234",
  "1q2w3e4r5t",
  "iloveyou12",
  "abcdefghij",
  "abcd123456",
  "admin12345",
  "administrator",
  "welcome123",
  "letmein123",
  "bangladesh",
  "bangladesh1",
  "bangladesh123",
  "markajul123",
  "markajulfurkan",
]);

const isRepeatedCharacter = (value: string): boolean => new Set(value).size <= 2;

const newPasswordSchema = z
  .string()
  .min(MIN_LENGTH, `Use at least ${MIN_LENGTH} characters`)
  .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_BYTES, {
    message: `Use at most ${MAX_BYTES} bytes (about ${MAX_BYTES} English characters)`,
  })
  .refine((value) => value.trim().length >= MIN_LENGTH, {
    message: "The password cannot be mostly spaces",
  })
  .refine((value) => !commonPasswords.has(value.toLowerCase()), {
    message: "This password is too common; choose another",
  })
  .refine((value) => !isRepeatedCharacter(value), {
    message: "Do not repeat the same one or two characters",
  });

type PasswordIdentity = Readonly<{ email: string | null; phone: string | null }>;

// Returns a message when the password is built from the user's own email or
// phone number, otherwise null.
const identityProblem = (password: string, identity: PasswordIdentity): string | null => {
  const lowered = password.toLowerCase();
  const emailName = identity.email?.split("@")[0]?.toLowerCase() ?? "";
  if (emailName.length >= 4 && lowered.includes(emailName)) {
    return "Do not use your email address in the password";
  }
  const phoneDigits = identity.phone?.replace(/\D/g, "") ?? "";
  const lastPhoneDigits = phoneDigits.slice(-8);
  if (lastPhoneDigits.length >= 6 && password.replace(/\D/g, "").includes(lastPhoneDigits)) {
    return "Do not use your phone number in the password";
  }
  return null;
};

export { identityProblem, MAX_BYTES, MIN_LENGTH, newPasswordSchema };
export type { PasswordIdentity };
