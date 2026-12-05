import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { voucherService } from "./voucher.service";
import type {
  createVoucherSchema,
  listVouchersSchema,
  reasonSchema,
  reverseSchema,
  updateVoucherSchema,
  voucherParamsSchema,
} from "./voucher.validation";

// General accounting, step 9b: vouchers. See docs/ACCOUNTING.md#vouchers.

const listVouchers: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listVouchersSchema>(response);
    const data = await voucherService.list(params.branchId, query);
    sendResponse(response, { statusCode: 200, message: "Vouchers retrieved successfully", data });
  } catch (error) {
    next(error);
  }
};

const getVoucher: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof voucherParamsSchema>(response);
    const data = await voucherService.get(params.branchId, params.voucherId);
    sendResponse(response, { statusCode: 200, message: "Voucher retrieved successfully", data });
  } catch (error) {
    next(error);
  }
};

const createVoucher: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createVoucherSchema>(response);
    const data = await voucherService.create(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Voucher saved as a draft", data });
  } catch (error) {
    next(error);
  }
};

const updateVoucher: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateVoucherSchema>(response);
    const data = await voucherService.update(
      params.branchId,
      params.voucherId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Voucher updated successfully", data });
  } catch (error) {
    next(error);
  }
};

const cancelVoucher: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    const data = await voucherService.cancel(
      params.branchId,
      params.voucherId,
      body.reason,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Voucher cancelled", data });
  } catch (error) {
    next(error);
  }
};

const postVoucher: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof voucherParamsSchema>(response);
    const data = await voucherService.post(
      params.branchId,
      params.voucherId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Voucher posted", data });
  } catch (error) {
    next(error);
  }
};

const reverseVoucher: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reverseSchema>(response);
    const data = await voucherService.reverse(
      params.branchId,
      params.voucherId,
      body.reason,
      body.date,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Voucher reversed", data });
  } catch (error) {
    next(error);
  }
};

export {
  cancelVoucher,
  createVoucher,
  getVoucher,
  listVouchers,
  postVoucher,
  reverseVoucher,
  updateVoucher,
};
