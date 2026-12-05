import type { RequestHandler, Response } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import type { BranchScope } from "../roles-permissions/branch-access.repository";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { feePaymentService } from "./fee-payment.service";
import type {
  addFineSchema,
  collectSchema,
  duesSchema,
  listSchema,
  receiptSchema,
  refundSchema,
  reverseSchema,
  waiveFineSchema,
} from "./fee-payment.validation";

// A user with all-branch access may undo a payment they took themselves.
const hasAllBranches = (response: Response): boolean =>
  (response.locals.branchScope as BranchScope | undefined)?.kind === "all";

const getStudentDues: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof duesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student dues retrieved successfully",
      data: await feePaymentService.dues(params.branchId, params.studentId),
    });
  } catch (error) {
    next(error);
  }
};

const collectPayment: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof collectSchema>(response);
    const result = await feePaymentService.collect(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: result.duplicate ? 200 : 201,
      message: result.duplicate
        ? "This payment was saved already"
        : "Payment received successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listPayments: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payments retrieved successfully",
      data: await feePaymentService.list(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const getReceipt: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof receiptSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Receipt retrieved successfully",
      data: await feePaymentService.receipt(params.branchId, params.paymentId),
    });
  } catch (error) {
    next(error);
  }
};

const addBillFine: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof addFineSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Fine added successfully",
      data: await feePaymentService.addFine(
        params.branchId,
        params.invoiceId,
        body.amount,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const waiveBillFine: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof waiveFineSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fine waived successfully",
      data: await feePaymentService.waiveFine(
        params.branchId,
        params.fineId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const reversePayment: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reverseSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payment reversed successfully",
      data: await feePaymentService.reverse(
        params.branchId,
        params.paymentId,
        body.reason,
        hasAllBranches(response),
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const refundPayment: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof refundSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payment refunded successfully",
      data: await feePaymentService.refund(
        params.branchId,
        params.paymentId,
        body,
        hasAllBranches(response),
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  addBillFine,
  collectPayment,
  getReceipt,
  getStudentDues,
  listPayments,
  refundPayment,
  reversePayment,
  waiveBillFine,
};
