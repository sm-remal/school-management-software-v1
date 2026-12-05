import { Router, type Request, type Response } from "express";
import { checkDatabaseReadiness, getDatabaseState } from "../../lib/prisma";
import { asyncHandler } from "../../utility/asyncHandler";
import { responseMessages } from "../../utility/responseMessages";
import { sendErrorResponse, sendResponse } from "../../utility/sendResponse";

type ReadinessCheck = () => Promise<boolean>;

const createHealthRouter = (readinessCheck: ReadinessCheck = checkDatabaseReadiness): Router => {
  const router = Router();

  router.get("/", (_request: Request, response: Response) => {
    sendResponse(response, {
      statusCode: 200,
      message: responseMessages.serviceAlive,
      data: {
        status: "alive",
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
      },
    });
  });

  router.get(
    "/ready",
    asyncHandler(async (_request: Request, response: Response) => {
      let databaseReady = false;

      try {
        databaseReady = await readinessCheck();
      } catch {
        databaseReady = false;
      }

      const healthDetails = {
        status: databaseReady ? "ready" : "not_ready",
        timestamp: new Date().toISOString(),
        checks: {
          database: databaseReady ? "up" : "down",
          databaseState: getDatabaseState(),
        },
      };

      if (!databaseReady) {
        sendErrorResponse(response, {
          statusCode: 503,
          message: responseMessages.serviceNotReady,
          code: "SERVICE_NOT_READY",
          details: healthDetails,
        });
        return;
      }

      sendResponse(response, {
        statusCode: 200,
        message: responseMessages.serviceReady,
        data: healthDetails,
      });
    }),
  );

  return router;
};

const healthRouter = createHealthRouter();

export { createHealthRouter };
export default healthRouter;
