import type { Request, RequestHandler, Response } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { certificateService } from "./certificate.service";
import type {
  cancelSchema,
  certificateSchema,
  checkSchema,
  issueSchema,
  listSchema,
} from "./certificate.validation";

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

const checkCertificateStudent = handle(200, "Student checked", async (_request, response) => {
  const { params } = getValidatedRequest<typeof checkSchema>(response);
  return certificateService.check(params.branchId, params.studentId);
});

const issueCertificate = handle(201, "Certificate issued", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof issueSchema>(response);
  return certificateService.issue(
    params.branchId,
    body,
    createAuditRequestContext(request, response),
  );
});

const listCertificates = handle(
  200,
  "Certificates retrieved successfully",
  async (_request, response) => {
    const { params } = getValidatedRequest<typeof listSchema>(response);
    return certificateService.list(params.branchId);
  },
);

const printCertificate = handle(200, "Certificate ready to print", async (request, response) => {
  const { params } = getValidatedRequest<typeof certificateSchema>(response);
  return certificateService.print(
    params.branchId,
    params.issueId,
    createAuditRequestContext(request, response),
  );
});

const cancelCertificate = handle(200, "Certificate cancelled", async (request, response) => {
  const { params, body } = getValidatedRequest<typeof cancelSchema>(response);
  return certificateService.cancel(
    params.branchId,
    params.issueId,
    body.reason,
    createAuditRequestContext(request, response),
  );
});

export {
  cancelCertificate,
  checkCertificateStudent,
  issueCertificate,
  listCertificates,
  printCertificate,
};
