import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { examDueService } from "./exam-due.service";
import type {
  admitCardsSchema,
  issueAdmitCardsSchema,
  waiveSchema,
  withdrawSchema,
} from "./exam-due.validation";

const getAdmitCards: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof admitCardsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admit cards retrieved successfully",
      data: await examDueService.admitCards(params.branchId, params.examId, query.sectionId),
    });
  } catch (error) {
    next(error);
  }
};

const issueAdmitCards: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof issueAdmitCardsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admit cards issued successfully",
      data: await examDueService.issueAdmitCards(
        params.branchId,
        params.examId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const waiveDues: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof waiveSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Dues waived successfully",
      data: await examDueService.waive(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const withdrawWaiver: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof withdrawSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Waiver withdrawn successfully",
      data: await examDueService.withdraw(
        params.branchId,
        params.waiverId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { getAdmitCards, issueAdmitCards, waiveDues, withdrawWaiver };
