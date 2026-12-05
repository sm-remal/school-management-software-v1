import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client";
import config from "../config";
import { logger, serializeError } from "../shared/logger";

type DatabaseState = "disconnected" | "connecting" | "connected" | "unhealthy" | "disconnecting";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const createPrismaClient = (): PrismaClient => {
  const adapter = new PrismaPg({ connectionString: config.database_url });
  return new PrismaClient({ adapter });
};

const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (config.node_env !== "production") {
  globalForPrisma.prisma = prisma;
}

let databaseState: DatabaseState = "disconnected";
let connectPromise: Promise<void> | undefined;
let disconnectPromise: Promise<void> | undefined;

const connectDatabase = async (): Promise<void> => {
  if (databaseState === "connected") {
    return;
  }

  if (connectPromise) {
    return connectPromise;
  }

  databaseState = "connecting";
  connectPromise = prisma
    .$connect()
    .then(() => {
      databaseState = "connected";
    })
    .catch((error: unknown) => {
      databaseState = "unhealthy";
      throw error;
    })
    .finally(() => {
      connectPromise = undefined;
    });

  return connectPromise;
};

const disconnectDatabase = async (): Promise<void> => {
  if (databaseState === "disconnected") {
    return;
  }

  if (disconnectPromise) {
    return disconnectPromise;
  }

  databaseState = "disconnecting";
  disconnectPromise = prisma.$disconnect().finally(() => {
    databaseState = "disconnected";
    disconnectPromise = undefined;
  });

  return disconnectPromise;
};

const checkDatabaseReadiness = async (): Promise<boolean> => {
  try {
    // A small type-safe Prisma query verifies both connectivity and that the
    // expected migrated schema is available. No raw SQL is used.
    await prisma.organization.findFirst({ select: { id: true } });
    databaseState = "connected";
    return true;
  } catch (error) {
    databaseState = "unhealthy";
    logger.warn(
      {
        event: "database.readiness.failed",
        error: serializeError(error),
      },
      "Database readiness check failed",
    );
    return false;
  }
};

const getDatabaseState = (): DatabaseState => databaseState;

export { checkDatabaseReadiness, connectDatabase, disconnectDatabase, getDatabaseState, prisma };
