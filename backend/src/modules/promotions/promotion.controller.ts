import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { promotionService } from "./promotion.service";
import type { planSchema, previewSchema, runSchema, undoSchema } from "./promotion.validation";

const getPromotionPlan: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof planSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Promotion plan retrieved successfully",
      data: await promotionService.plan(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const previewPromotion: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof previewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Promotion preview retrieved successfully",
      data: await promotionService.preview(params.branchId, body),
    });
  } catch (error) {
    next(error);
  }
};

const runPromotion: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof runSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Students moved to next year successfully",
      data: await promotionService.run(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const undoPromotion: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof undoSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Promotion undone successfully",
      data: await promotionService.undo(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { getPromotionPlan, previewPromotion, runPromotion, undoPromotion };
