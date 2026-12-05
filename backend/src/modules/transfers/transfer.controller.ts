import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { requestGrants } from "../../middlewares/request-grants";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { transferService } from "./transfer.service";
import type {
  acceptSchema,
  approveSchema,
  cancelCertificateSchema,
  certificateSchema,
  certificatesSchema,
  checkSchema,
  leavingSchema,
  listSchema,
  reasonSchema,
  requestSchema,
} from "./transfer.validation";

// Whether the user may waive unpaid fees for a TC: fees.approve for the branch.
const canWaiveDues = async (response: Response, branchId: string): Promise<boolean> => {
  const grants = await requestGrants(response, getAuthenticatedUser(response).id);
  if (!grants.codes.has("fees.approve")) return false;
  const scope = grants.scopeFor("fees.approve");
  return scope.kind === "all" || scope.branchIds.includes(branchId);
};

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

const checkTransferStudent = handle(200, "Student checked", async (_request, response) => {
  const { params } = getValidatedRequest<typeof checkSchema>(response);
  return transferService.check(params.branchId, params.studentId);
});

const issueLeavingTc = handle(201, "Transfer certificate issued", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof leavingSchema>(response);
  return transferService.issueLeaving(
    params.branchId,
    body,
    { reason: body.duesWaiverReason, allowed: await canWaiveDues(response, params.branchId) },
    createAuditRequestContext(request, response),
  );
});

const listTransfers = handle(
  200,
  "Transfers retrieved successfully",
  async (_request, response) => {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    return transferService.list(params.branchId, query.direction);
  },
);

const requestTransfer = handle(201, "Transfer requested", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof requestSchema>(response);
  return transferService.request(
    params.branchId,
    body,
    createAuditRequestContext(request, response),
  );
});

const approveTransfer = handle(
  200,
  "Transfer approved and TC issued",
  async (request, response) => {
    const { params, body } = getValidatedRequest<typeof approveSchema>(response);
    return transferService.approve(
      params.branchId,
      params.transferId,
      body,
      { reason: body.duesWaiverReason, allowed: await canWaiveDues(response, params.branchId) },
      createAuditRequestContext(request, response),
    );
  },
);

const cancelTransfer = handle(200, "Transfer cancelled", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
  return transferService.cancel(
    params.branchId,
    params.transferId,
    body.reason,
    createAuditRequestContext(request, response),
  );
});

const rejectTransfer = handle(200, "Transfer rejected", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
  return transferService.reject(
    params.branchId,
    params.transferId,
    body.reason,
    createAuditRequestContext(request, response),
  );
});

const acceptTransfer = handle(200, "Transfer accepted", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof acceptSchema>(response);
  return transferService.accept(
    params.branchId,
    params.transferId,
    body,
    createAuditRequestContext(request, response),
  );
});

const listCertificates = handle(
  200,
  "Transfer certificates retrieved successfully",
  async (_request, response) => {
    const { params } = getValidatedRequest<typeof certificatesSchema>(response);
    return transferService.certificates(params.branchId);
  },
);

const printCertificate = handle(
  200,
  "Transfer certificate ready to print",
  async (request, response) => {
    const { params } = getValidatedRequest<typeof certificateSchema>(response);
    return transferService.print(
      params.branchId,
      params.issueId,
      createAuditRequestContext(request, response),
    );
  },
);

const cancelCertificate = handle(
  200,
  "Transfer certificate cancelled",
  async (request, response) => {
    const { params, body } = getValidatedRequest<typeof cancelCertificateSchema>(response);
    return transferService.cancelCertificate(
      params.branchId,
      params.issueId,
      body.reason,
      createAuditRequestContext(request, response),
    );
  },
);

export {
  acceptTransfer,
  approveTransfer,
  cancelCertificate,
  cancelTransfer,
  checkTransferStudent,
  issueLeavingTc,
  listCertificates,
  listTransfers,
  printCertificate,
  rejectTransfer,
  requestTransfer,
};
