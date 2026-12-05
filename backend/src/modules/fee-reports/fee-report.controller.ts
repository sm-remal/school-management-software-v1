import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { feeReportService } from "./fee-report.service";
import type {
  agingSchema,
  allCollectionSchema,
  allMonthlySchema,
  collectionSchema,
  duesSchema,
  ledgerSchema,
  monthlySchema,
} from "./fee-report.validation";

const getDues: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof duesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Dues list retrieved successfully",
      data: await feeReportService.dues(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const getAging: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof agingSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Dues by age retrieved successfully",
      data: await feeReportService.aging(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const getCollection: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof collectionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Collection report retrieved successfully",
      data: await feeReportService.collection({ kind: "branch", branchId: params.branchId }, query),
    });
  } catch (error) {
    next(error);
  }
};

const getAllCollection: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof allCollectionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Collection report retrieved successfully",
      data: await feeReportService.collection({ kind: "all" }, query),
    });
  } catch (error) {
    next(error);
  }
};

const getLedger: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof ledgerSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student ledger retrieved successfully",
      data: await feeReportService.ledger(params.branchId, params.studentId, query.academicYearId),
    });
  } catch (error) {
    next(error);
  }
};

const getMonthly: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof monthlySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Monthly summary retrieved successfully",
      data: await feeReportService.monthly(
        { kind: "branch", branchId: params.branchId },
        query.month,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const getAllMonthly: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof allMonthlySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Monthly summary retrieved successfully",
      data: await feeReportService.monthly({ kind: "all" }, query.month),
    });
  } catch (error) {
    next(error);
  }
};

export { getAging, getAllCollection, getAllMonthly, getCollection, getDues, getLedger, getMonthly };
