/// <reference types="node" />
/// <reference path="./types/express.d.ts" />
import type { Server } from "node:http";
import app from "./app";
import config from "./config";
import { connectDatabase, disconnectDatabase } from "./lib/prisma";
import { providerFor } from "./modules/sms/sms.provider";
import { prismaSmsRepository } from "./modules/sms/sms.service";
import { createSmsWorker } from "./modules/sms/sms.worker";
import { logger, serializeError } from "./shared/logger";

const port = config.port;
const shutdownTimeoutMilliseconds = 10_000;

let httpServer: Server | undefined;
let shutdownStarted = false;
let stopSmsWorker: (() => void) | undefined;

const listen = async (): Promise<Server> =>
  new Promise((resolve, reject) => {
    const server = app.listen(port);

    server.once("listening", () => resolve(server));
    server.once("error", reject);
  });

const closeHttpServer = async (): Promise<void> => {
  if (!httpServer?.listening) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    httpServer?.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
};

const shutdown = async (reason: string, exitCode = 0): Promise<void> => {
  if (shutdownStarted) {
    return;
  }

  shutdownStarted = true;
  logger.info({ event: "server.shutdown.started", reason }, "Shutting down server");

  const forceShutdownTimer = setTimeout(() => {
    logger.fatal({ event: "server.shutdown.timeout", reason }, "Graceful shutdown timed out");
    process.exit(exitCode || 1);
  }, shutdownTimeoutMilliseconds);
  forceShutdownTimer.unref();

  try {
    stopSmsWorker?.();
    await closeHttpServer();
    await disconnectDatabase();
    process.exitCode = exitCode;
    logger.info(
      { event: "server.shutdown.completed", reason, exitCode },
      "Server shutdown completed",
    );
  } catch (error) {
    logger.error(
      {
        event: "server.shutdown.failed",
        reason,
        error: serializeError(error),
      },
      "Graceful shutdown failed",
    );
    process.exitCode = 1;
  } finally {
    clearTimeout(forceShutdownTimer);
  }
};

const startServer = async (): Promise<void> => {
  await connectDatabase();
  logger.info({ event: "database.connected" }, "Prisma connected to the database successfully");

  try {
    httpServer = await listen();
    logger.info({ event: "server.started", port }, "School Management System server started");
    // SMS step 12a: send queued messages in the background (docs/SMS.md).
    const smsProvider = providerFor(config.sms_provider);
    if (smsProvider) {
      stopSmsWorker = createSmsWorker({
        repository: prismaSmsRepository,
        provider: smsProvider,
      }).start();
      logger.info(
        { event: "sms.worker.started", provider: smsProvider.name },
        "SMS worker started",
      );
    }
  } catch (error) {
    await disconnectDatabase();
    throw error;
  }
};

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.once("uncaughtException", (error) => {
  logger.fatal(
    { event: "process.uncaught_exception", error: serializeError(error) },
    "Uncaught exception",
  );
  void shutdown("uncaughtException", 1);
});

process.once("unhandledRejection", (reason) => {
  logger.fatal(
    { event: "process.unhandled_rejection", error: serializeError(reason) },
    "Unhandled rejection",
  );
  void shutdown("unhandledRejection", 1);
});

void startServer().catch(async (error: unknown) => {
  logger.fatal(
    { event: "server.start.failed", error: serializeError(error) },
    "Failed to start server",
  );
  await disconnectDatabase().catch(() => undefined);
  process.exitCode = 1;
});

export { shutdown, startServer };
