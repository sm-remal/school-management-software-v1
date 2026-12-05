import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { studentLeaveService } from "./student-leave.service";
import type {
  createSchema,
  decisionSchema,
  listSchema,
  previewSchema,
  searchSchema,
  sectionStudentsSchema,
  sectionsSchema,
} from "./student-leave.validation";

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

const listRequests = handle(
  200,
  "Student leave applications retrieved successfully",
  (_request, response) => {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    return studentLeaveService.listRequests(params.branchId, query);
  },
);

// Student picker for the application form (name or student number).
const searchStudents = handle(200, "Students found", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof searchSchema>(response);
  return studentLeaveService.searchStudents(params.branchId, query.search);
});

// Class → section → student picker (roll order).
const listSections = handle(200, "Sections retrieved successfully", (_request, response) => {
  const { params } = getValidatedRequest<typeof sectionsSchema>(response);
  return studentLeaveService.listSections(params.branchId);
});

const listSectionStudents = handle(
  200,
  "Section students retrieved successfully",
  (_request, response) => {
    const { params } = getValidatedRequest<typeof sectionStudentsSchema>(response);
    return studentLeaveService.listSectionStudents(params.branchId, params.sectionId);
  },
);

const previewDays = handle(200, "Leave days counted", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof previewSchema>(response);
  return studentLeaveService.previewDays(
    params.branchId,
    query.studentId,
    query.fromDate,
    query.toDate,
  );
});

const createRequest = handle(201, "Student leave recorded", (request, response) => {
  const { params, body } = getValidatedRequest<typeof createSchema>(response);
  return studentLeaveService.createRequest(
    actor(response),
    params.branchId,
    { ...body, requestedBy: body.requestedBy ?? null },
    createAuditRequestContext(request, response),
  );
});

const reviewRequest = (decision: "APPROVED" | "REJECTED") =>
  handle(
    200,
    decision === "APPROVED" ? "Leave approved" : "Leave rejected",
    (request, response) => {
      const { params, body } = getValidatedRequest<typeof decisionSchema>(response);
      return studentLeaveService.reviewRequest(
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
  return studentLeaveService.cancelRequest(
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
  listRequests,
  listSectionStudents,
  listSections,
  previewDays,
  reviewRequest,
  searchStudents,
};
