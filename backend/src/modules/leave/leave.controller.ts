import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { leaveService } from "./leave.service";
import type {
  balancesSchema,
  createRequestSchema,
  createTypeSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  updateTypeSchema,
} from "./leave.validation";

const handle =
  (
    statusCode: number,
    message: string,
    run: (request: Request, response: Response) => Promise<unknown>,
  ): RequestHandler =>
  async (request, response, next) => {
    try {
      sendResponse(response, { statusCode, message, data: await run(request, response) });
    } catch (error) {
      next(error);
    }
  };

const actor = (response: Response) => getAuthenticatedUser(response).id;

// Leave types: organization-wide (changes need organization scope; checked in the service).
const listTypes = handle(200, "Leave types retrieved successfully", () => leaveService.listTypes());

const createType = handle(201, "Leave type created", (request, response) => {
  const { body } = getValidatedRequest<typeof createTypeSchema>(response);
  return leaveService.createType(
    actor(response),
    body,
    createAuditRequestContext(request, response),
  );
});

const updateType = handle(200, "Leave type updated", (request, response) => {
  const { params, body } = getValidatedRequest<typeof updateTypeSchema>(response);
  return leaveService.updateType(
    actor(response),
    params.leaveTypeId,
    body,
    createAuditRequestContext(request, response),
  );
});

// Applications (branch-scoped).
const listRequests = handle(
  200,
  "Leave applications retrieved successfully",
  (_request, response) => {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    return leaveService.listRequests(params.branchId, query);
  },
);

const previewDays = handle(200, "Leave days counted", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof previewSchema>(response);
  return leaveService.previewDays(params.branchId, query.employeeId, query.fromDate, query.toDate);
});

const getBalances = handle(200, "Leave balances retrieved successfully", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof balancesSchema>(response);
  return leaveService.getBalances(params.branchId, query.year);
});

const createRequest = handle(201, "Leave application submitted", (request, response) => {
  const { params, body } = getValidatedRequest<typeof createRequestSchema>(response);
  return leaveService.createRequest(
    actor(response),
    params.branchId,
    { ...body, reason: body.reason ?? null },
    createAuditRequestContext(request, response),
  );
});

const reviewRequest = (decision: "APPROVED" | "REJECTED") =>
  handle(
    200,
    decision === "APPROVED" ? "Leave approved" : "Leave rejected",
    (request, response) => {
      const { params, body } = getValidatedRequest<typeof decisionSchema>(response);
      return leaveService.reviewRequest(
        actor(response),
        params.branchId,
        params.requestId,
        decision,
        body.remarks ?? null,
        createAuditRequestContext(request, response),
      );
    },
  );

const cancelRequest = handle(200, "Leave cancelled", (request, response) => {
  const { params, body } = getValidatedRequest<typeof decisionSchema>(response);
  return leaveService.cancelRequest(
    actor(response),
    params.branchId,
    params.requestId,
    body.remarks ?? null,
    createAuditRequestContext(request, response),
  );
});

export {
  cancelRequest,
  createRequest,
  createType,
  getBalances,
  listRequests,
  listTypes,
  previewDays,
  reviewRequest,
  updateType,
};
