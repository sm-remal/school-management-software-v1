import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { reportCardService } from "./report-card.service";
import type { reportCardSchema } from "./report-card.validation";

const getReportCards: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof reportCardSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Report cards retrieved successfully",
      data: await reportCardService.getReportCards(params.branchId, params, query),
    });
  } catch (error) {
    next(error);
  }
};

export { getReportCards };
