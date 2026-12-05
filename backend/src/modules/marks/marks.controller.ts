import type { RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { marksService } from "./marks.service";
import type {
  overviewSchema,
  reasonSchema,
  saveSheetSchema,
  sheetSchema,
} from "./marks.validation";

const actor = (response: Response) => getAuthenticatedUser(response).id;

const getMarksOverview: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof overviewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheets retrieved successfully",
      data: await marksService.overview(actor(response), params.branchId, params.examId),
    });
  } catch (error) {
    next(error);
  }
};

const getMarkSheet: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof sheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheet retrieved successfully",
      data: await marksService.getSheet(actor(response), params.branchId, params),
    });
  } catch (error) {
    next(error);
  }
};

const saveMarkSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof saveSheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Marks saved successfully",
      data: await marksService.saveSheet(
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

const submitMarkSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof sheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheet submitted successfully",
      data: await marksService.submitSheet(
        actor(response),
        params.branchId,
        params,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const lockMarkSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof sheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheet verified and locked successfully",
      data: await marksService.lockSheet(
        actor(response),
        params.branchId,
        params,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const returnMarkSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheet returned to the subject teacher",
      data: await marksService.returnSheet(
        actor(response),
        params.branchId,
        params,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const unlockMarkSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Mark sheet unlocked successfully",
      data: await marksService.unlockSheet(
        actor(response),
        params.branchId,
        params,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  getMarkSheet,
  getMarksOverview,
  lockMarkSheet,
  returnMarkSheet,
  saveMarkSheet,
  submitMarkSheet,
  unlockMarkSheet,
};
