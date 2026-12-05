import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { meService } from "./me.service";
import type {
  applySchema,
  leaveOverviewSchema,
  previewSchema,
  withdrawSchema,
} from "./me.validation";

const handle =
  (
    statusCode: number,
    message: string,
    run: (request: Request, response: Response, userId: string) => Promise<unknown>,
  ): RequestHandler =>
  async (request, response, next) => {
    try {
      const userId = getAuthenticatedUser(response).id;
      sendResponse(response, { statusCode, message, data: await run(request, response, userId) });
    } catch (error) {
      next(error);
    }
  };

const myEmployee = handle(200, "Linked employee retrieved", (_request, _response, userId) =>
  meService.employee(userId),
);

const myLeave = handle(200, "Leave retrieved", (_request, response, userId) => {
  const { query } = getValidatedRequest<typeof leaveOverviewSchema>(response);
  return meService.leaveOverview(userId, query.year);
});

const previewMyLeave = handle(200, "Leave days counted", (_request, response, userId) => {
  const { query } = getValidatedRequest<typeof previewSchema>(response);
  return meService.previewLeave(userId, query.fromDate, query.toDate);
});

const applyForLeave = handle(201, "Leave application sent", (request, response, userId) => {
  const { body } = getValidatedRequest<typeof applySchema>(response);
  return meService.applyLeave(userId, body, createAuditRequestContext(request, response));
});

const withdrawMyLeave = handle(200, "Leave application withdrawn", (request, response, userId) => {
  const { params } = getValidatedRequest<typeof withdrawSchema>(response);
  return meService.withdrawLeave(
    userId,
    params.requestId,
    createAuditRequestContext(request, response),
  );
});

const myRoutine = handle(200, "Routine retrieved", (_request, _response, userId) =>
  meService.routine(userId),
);

export { applyForLeave, myEmployee, myLeave, myRoutine, previewMyLeave, withdrawMyLeave };
