import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { dashboardService } from "./dashboard.service";
import type { summarySchema } from "./dashboard.validation";

const summary: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof summarySchema>(response);
    const user = getAuthenticatedUser(response);
    const data = await dashboardService.summary(
      user.id,
      query.branchId ? { kind: "branch", branchId: query.branchId } : { kind: "all" },
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Dashboard summary retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export { summary };
