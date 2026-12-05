import type { RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { conductService } from "./conduct.service";
import type { overviewSchema, saveSheetSchema, sheetSchema } from "./conduct.validation";

const actor = (response: Response) => getAuthenticatedUser(response).id;

const getConductOverview: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof overviewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Conduct sheets retrieved successfully",
      data: await conductService.overview(actor(response), params.branchId, params.semesterId),
    });
  } catch (error) {
    next(error);
  }
};

const getConductSheet: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof sheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Conduct sheet retrieved successfully",
      data: await conductService.getSheet(actor(response), params.branchId, params),
    });
  } catch (error) {
    next(error);
  }
};

const saveConductSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof saveSheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Conduct grades saved successfully",
      data: await conductService.saveSheet(
        actor(response),
        params.branchId,
        params,
        body.entries,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { getConductOverview, getConductSheet, saveConductSheet };
