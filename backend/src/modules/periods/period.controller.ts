import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { periodService } from "./period.service";
import type {
  createPeriodSchema,
  listPeriodsSchema,
  periodParamsSchema,
  updatePeriodSchema,
} from "./period.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof listPeriodsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Periods retrieved successfully",
      data: await periodService.listPeriods(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createPeriodSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Period created successfully",
      data: await periodService.createPeriod(
        { ...body, branchId: params.branchId },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updatePeriodSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Period updated successfully",
      data: await periodService.updatePeriod(
        params.periodId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof periodParamsSchema>(response);
    await periodService.deletePeriod(
      params.periodId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Period deleted successfully", data: null });
  } catch (error) {
    next(error);
  }
};

export { create, list, remove, update };
