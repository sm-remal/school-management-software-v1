import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { feeInvoiceService } from "./fee-invoice.service";
import type {
  cancelSchema,
  detailSchema,
  listSchema,
  monthlySchema,
  oneTimeSchema,
  setupSchema,
} from "./fee-invoice.validation";

const getBillSetup: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof setupSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Bill setup retrieved successfully",
      data: await feeInvoiceService.setup(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const listBills: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Bills retrieved successfully",
      data: await feeInvoiceService.list(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const previewMonthlyBills: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof monthlySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Monthly bills previewed successfully",
      data: await feeInvoiceService.previewMonthly(params.branchId, body),
    });
  } catch (error) {
    next(error);
  }
};

const createMonthlyBills: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof monthlySchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Monthly bills created successfully",
      data: await feeInvoiceService.createMonthly(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const previewOneTimeBills: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof oneTimeSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "One-time bills previewed successfully",
      data: await feeInvoiceService.previewOneTime(params.branchId, body),
    });
  } catch (error) {
    next(error);
  }
};

const createOneTimeBills: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof oneTimeSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "One-time bills created successfully",
      data: await feeInvoiceService.createOneTime(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const getBill: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof detailSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Bill retrieved successfully",
      data: await feeInvoiceService.detail(params.branchId, params.invoiceId),
    });
  } catch (error) {
    next(error);
  }
};

const cancelBill: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof cancelSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Bill cancelled successfully",
      data: await feeInvoiceService.cancel(
        params.branchId,
        params.invoiceId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  cancelBill,
  createMonthlyBills,
  createOneTimeBills,
  getBill,
  getBillSetup,
  listBills,
  previewMonthlyBills,
  previewOneTimeBills,
};
