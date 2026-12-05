import { logger, serializeError } from "../../shared/logger";
import type { SmsProvider, SmsRepository } from "./sms.interface";
import { inQuietHours, retryDelay, STALE_AFTER_MS } from "./sms.text";

// SMS step 12a: sends queued messages in the background, inside the API
// process. See docs/SMS.md#how-messages-go-out.
// - Every run: queue stuck messages again, then send up to `batch` due ones.
// - Nothing is sent in quiet hours (21:00–08:00 Dhaka).
// - A failed send is tried again after 5 and then 30 minutes; after the
//   third failure the message is FAILED with the reason.

const BATCH = 50;
const INTERVAL_MS = 30_000;

type WorkerOptions = Readonly<{
  repository: SmsRepository;
  provider: SmsProvider;
  now?: () => Date;
  batch?: number;
}>;

type RunResult = Readonly<{ sent: number; failed: number; skipped: "quiet" | null }>;

const createSmsWorker = (options: WorkerOptions) => {
  const now = options.now ?? (() => new Date());
  const batch = options.batch ?? BATCH;
  let running = false;

  const runOnce = async (): Promise<RunResult> => {
    const start = now();
    await options.repository.releaseStale(new Date(start.getTime() - STALE_AFTER_MS));
    if (inQuietHours(start)) return { sent: 0, failed: 0, skipped: "quiet" };
    let sent = 0;
    let failed = 0;
    for (const id of await options.repository.dueIds(start, batch)) {
      if (!(await options.repository.claim(id, now()))) continue;
      const message = await options.repository.find(id);
      if (!message) continue;
      try {
        const result = await options.provider.send(message.recipient, message.body);
        await options.repository.markSent(
          id,
          options.provider.name,
          result.providerMessageId,
          now(),
        );
        sent += 1;
      } catch (error) {
        const delay = retryDelay(message.attempts + 1);
        const reason = error instanceof Error ? error.message : String(error);
        await options.repository.markFailed(
          id,
          reason.slice(0, 500),
          delay === null ? null : new Date(now().getTime() + delay),
        );
        failed += 1;
      }
    }
    return { sent, failed, skipped: null };
  };

  // Runs every 30 seconds; a run never overlaps the previous one.
  const start = (intervalMs = INTERVAL_MS): (() => void) => {
    const timer = setInterval(() => {
      if (running) return;
      running = true;
      runOnce()
        .then((result) => {
          if (result.sent + result.failed > 0)
            logger.info({ event: "sms.worker.run", ...result }, "SMS sent");
        })
        .catch((error: unknown) =>
          logger.error(
            { event: "sms.worker.failed", error: serializeError(error) },
            "SMS worker run failed",
          ),
        )
        .finally(() => {
          running = false;
        });
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  };

  return { runOnce, start };
};

export { createSmsWorker };
