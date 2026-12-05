import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { feeService } from "./fee.service";
import type {
  createHeadSchema,
  feeListSchema,
  headParamsSchema,
  rateHistorySchema,
  rateParamsSchema,
  setRatesSchema,
  updateHeadSchema,
} from "./fee.validation";

const listFeeHeads: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Fee heads retrieved successfully",
      data: await feeService.listHeads(),
    });
  } catch (error) {
    next(error);
  }
};

const createFeeHead: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createHeadSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Fee head created successfully",
      data: await feeService.createHead(body, createAuditRequestContext(request, response)),
    });
  } catch (error) {
    next(error);
  }
};

const updateFeeHead: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateHeadSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee head updated successfully",
      data: await feeService.updateHead(
        params.headId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteFeeHead: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof headParamsSchema>(response);
    await feeService.deleteHead(params.headId, createAuditRequestContext(request, response));
    sendResponse(response, {
      statusCode: 200,
      message: "Fee head deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const getFeeList: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof feeListSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee list retrieved successfully",
      data: await feeService.getFeeList(query.date),
    });
  } catch (error) {
    next(error);
  }
};

const getFeeRateHistory: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof rateHistorySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee rate history retrieved successfully",
      data: await feeService.getRateHistory(query.className),
    });
  } catch (error) {
    next(error);
  }
};

const setFeeRates: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof setRatesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Fee rates saved successfully",
      data: await feeService.setRates(
        body.effectiveFrom,
        body.rates,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteFeeRate: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof rateParamsSchema>(response);
    await feeService.deleteRate(params.rateId, createAuditRequestContext(request, response));
    sendResponse(response, {
      statusCode: 200,
      message: "Fee rate deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export {
  createFeeHead,
  deleteFeeHead,
  deleteFeeRate,
  getFeeList,
  getFeeRateHistory,
  listFeeHeads,
  setFeeRates,
  updateFeeHead,
};
