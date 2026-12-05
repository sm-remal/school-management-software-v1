import type { RequestHandler, Response } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import type { BranchScope } from "../roles-permissions/branch-access.repository";
import { feeDiscountService } from "./fee-discount.service";
import type {
  approveSchema,
  createSchema,
  endSchema,
  listSchema,
  noteSchema,
  previewSchema,
  studentSearchSchema,
} from "./fee-discount.validation";

// Access to all branches lets an approver approve their own request.
const hasAllBranches = (response: Response): boolean =>
  (response.locals.branchScope as BranchScope | undefined)?.kind === "all";

const listFeeDiscounts: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee discounts retrieved successfully",
      data: await feeDiscountService.list(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const searchDiscountStudents: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof studentSearchSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Students retrieved successfully",
      data: await feeDiscountService.searchStudents(params.branchId, query.search),
    });
  } catch (error) {
    next(error);
  }
};

const previewStudentFees: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof previewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee preview retrieved successfully",
      data: await feeDiscountService.preview(params.branchId, params.studentId, query.date),
    });
  } catch (error) {
    next(error);
  }
};

const createFeeDiscount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Fee discount requested successfully",
      data: await feeDiscountService.create(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const approveFeeDiscount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof approveSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee discount approved successfully",
      data: await feeDiscountService.approve(
        params.branchId,
        params.discountId,
        body.note,
        hasAllBranches(response),
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const rejectFeeDiscount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof noteSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee discount rejected successfully",
      data: await feeDiscountService.reject(
        params.branchId,
        params.discountId,
        body.note,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const cancelFeeDiscount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof noteSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee discount cancelled successfully",
      data: await feeDiscountService.cancel(
        params.branchId,
        params.discountId,
        body.note,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const endFeeDiscount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof endSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee discount ended successfully",
      data: await feeDiscountService.end(
        params.branchId,
        params.discountId,
        body.endDate,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  approveFeeDiscount,
  cancelFeeDiscount,
  createFeeDiscount,
  endFeeDiscount,
  listFeeDiscounts,
  previewStudentFees,
  rejectFeeDiscount,
  searchDiscountStudents,
};
