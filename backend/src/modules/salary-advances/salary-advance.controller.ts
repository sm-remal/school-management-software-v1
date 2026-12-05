import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { salaryAdvanceService } from "./salary-advance.service";
import type {
  cancelSchema,
  detailSchema,
  giveSchema,
  listSchema,
  postponeSchema,
  repaySchema,
} from "./salary-advance.validation";

const listSalaryAdvances: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary advances retrieved successfully",
      data: await salaryAdvanceService.list(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const getSalaryAdvance: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof detailSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary advance retrieved successfully",
      data: await salaryAdvanceService.detail(params.branchId, params.advanceId),
    });
  } catch (error) {
    next(error);
  }
};

const previewSalaryAdvance: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof giveSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary advance preview calculated successfully",
      data: await salaryAdvanceService.preview(params.branchId, body),
    });
  } catch (error) {
    next(error);
  }
};

const giveSalaryAdvance: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof giveSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Salary advance given successfully",
      data: await salaryAdvanceService.give(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const postponeSalaryAdvance: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof postponeSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Instalment postponed successfully",
      data: await salaryAdvanceService.postpone(
        params.branchId,
        params.advanceId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const repaySalaryAdvance: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof repaySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary advance paid back successfully",
      data: await salaryAdvanceService.repay(
        params.branchId,
        params.advanceId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const cancelSalaryAdvance: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof cancelSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary advance cancelled successfully",
      data: await salaryAdvanceService.cancel(
        params.branchId,
        params.advanceId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  cancelSalaryAdvance,
  getSalaryAdvance,
  giveSalaryAdvance,
  listSalaryAdvances,
  postponeSalaryAdvance,
  previewSalaryAdvance,
  repaySalaryAdvance,
};
