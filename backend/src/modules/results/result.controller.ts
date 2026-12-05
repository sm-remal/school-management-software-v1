import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { examDueService } from "../exam-dues/exam-due.service";
import { resultService } from "./result.service";
import type { examResultSchema, unpublishSchema } from "./result.validation";

const getExamResults: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examResultSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Results retrieved successfully",
      data: await resultService.getResults(params.branchId, params.examId),
    });
  } catch (error) {
    next(error);
  }
};

const calculateExamResults: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examResultSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Results calculated successfully",
      data: await resultService.calculate(
        params.branchId,
        params.examId,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const publishExamResults: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examResultSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Results published successfully",
      data: await resultService.publish(
        params.branchId,
        params.examId,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const unpublishExamResults: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof unpublishSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Results unpublished successfully",
      data: await resultService.unpublish(
        params.branchId,
        params.examId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const getExamTabulation: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examResultSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Tabulation retrieved successfully",
      // With each student's dues state (Phase 8 step 7): a withheld result is
      // marked on the sheet and can be waived.
      data: await examDueService.withTabulationDues(
        params.branchId,
        await resultService.getTabulation(params.branchId, params.examId),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  calculateExamResults,
  getExamResults,
  getExamTabulation,
  publishExamResults,
  unpublishExamResults,
};
