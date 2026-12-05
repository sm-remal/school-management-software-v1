import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { accountingService } from "./accounting.service";
import type {
  accountParamsSchema,
  carryForwardRunSchema,
  carryForwardSchema,
  accountStatusSchema,
  branchSchema,
  createAccountSchema,
  createFiscalYearSchema,
  fiscalYearParamsSchema,
  saveOpeningsSchema,
  updateAccountSchema,
  updateFiscalYearSchema,
} from "./accounting.validation";

// General accounting, step 9a. See docs/ACCOUNTING.md.

const listAccounts: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    const data = await accountingService.listAccounts(params.branchId);
    sendResponse(response, { statusCode: 200, message: "Accounts retrieved successfully", data });
  } catch (error) {
    next(error);
  }
};

const createAccount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createAccountSchema>(response);
    const data = await accountingService.createAccount(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Account created successfully", data });
  } catch (error) {
    next(error);
  }
};

const loadStandardChart: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    const data = await accountingService.loadStandardChart(
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Standard chart of accounts loaded", data });
  } catch (error) {
    next(error);
  }
};

const updateAccount: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateAccountSchema>(response);
    const data = await accountingService.updateAccount(
      params.branchId,
      params.accountId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Account updated successfully", data });
  } catch (error) {
    next(error);
  }
};

const setAccountStatus: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof accountStatusSchema>(response);
    const data = await accountingService.updateAccount(
      params.branchId,
      params.accountId,
      { isActive: body.isActive },
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: body.isActive ? "Account made active" : "Account made inactive",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const deleteAccount: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof accountParamsSchema>(response);
    await accountingService.deleteAccount(
      params.branchId,
      params.accountId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Account deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const listFiscalYears: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    const data = await accountingService.listFiscalYears(params.branchId);
    sendResponse(response, {
      statusCode: 200,
      message: "Fiscal years retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const createFiscalYear: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createFiscalYearSchema>(response);
    const data = await accountingService.createFiscalYear(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Fiscal year created successfully", data });
  } catch (error) {
    next(error);
  }
};

const updateFiscalYear: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateFiscalYearSchema>(response);
    const data = await accountingService.updateFiscalYear(
      params.branchId,
      params.fiscalYearId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Fiscal year updated successfully", data });
  } catch (error) {
    next(error);
  }
};

const deleteFiscalYear: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof fiscalYearParamsSchema>(response);
    await accountingService.deleteFiscalYear(
      params.branchId,
      params.fiscalYearId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Fiscal year deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const getOpeningBalances: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof fiscalYearParamsSchema>(response);
    const data = await accountingService.getOpeningBalances(params.branchId, params.fiscalYearId);
    sendResponse(response, {
      statusCode: 200,
      message: "Opening balances retrieved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const saveOpeningBalances: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof saveOpeningsSchema>(response);
    const data = await accountingService.saveOpeningBalances(
      params.branchId,
      params.fiscalYearId,
      body.entries,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Opening balances saved successfully",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const previewCarryForward: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof carryForwardSchema>(response);
    const data = await accountingService.planCarryForward(
      params.branchId,
      params.fiscalYearId,
      query.surplusAccountId,
    );
    sendResponse(response, { statusCode: 200, message: "Carry forward prepared", data });
  } catch (error) {
    next(error);
  }
};

const carryForward: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof carryForwardRunSchema>(response);
    const data = await accountingService.carryForward(
      params.branchId,
      params.fiscalYearId,
      body.surplusAccountId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Balances carried forward", data });
  } catch (error) {
    next(error);
  }
};

export {
  carryForward,
  createAccount,
  createFiscalYear,
  deleteAccount,
  deleteFiscalYear,
  getOpeningBalances,
  listAccounts,
  listFiscalYears,
  loadStandardChart,
  previewCarryForward,
  saveOpeningBalances,
  setAccountStatus,
  updateAccount,
  updateFiscalYear,
};
