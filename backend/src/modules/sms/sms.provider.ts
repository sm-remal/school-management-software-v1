import { randomUUID } from "node:crypto";
import type { SmsProvider } from "./sms.interface";

// SMS step 12a: the way out. Only the test adapter exists until the client
// names an SMS company; its adapter goes here and is picked by SMS_PROVIDER.
// See docs/SMS.md#adding-a-provider.

// Sends nothing: the message is marked sent with a "test-" id, so the whole
// flow (queue, worker, log) can be tried without cost.
const testProvider: SmsProvider = {
  name: "test",
  send: async () => ({ providerMessageId: `test-${randomUUID()}` }),
};

// The adapter for a setting, or null when sending is off.
const providerFor = (setting: "off" | "test"): SmsProvider | null =>
  setting === "test" ? testProvider : null;

export { providerFor, testProvider };
