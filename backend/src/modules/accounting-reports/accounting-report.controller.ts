import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { accountingReportService } from "./accounting-report.service";
import type {
  asOnSchema,
  bookSchema,
  ledgerSchema,
  rangeSchema,
} from "./accounting-report.validation";

// General accounting, step 9c: reports. See docs/ACCOUNTING.md#reports.

const send = (response: Parameters<RequestHandler>[1], data: unknown) =>
  sendResponse(response, { statusCode: 200, message: "Report prepared", data });

const getLedgerReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof ledgerSchema>(response);
    send(
      response,
      await accountingReportService.ledger(params.branchId, query.accountId, query.from, query.to),
    );
  } catch (error) {
    next(error);
  }
};

const getCashBook: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof bookSchema>(response);
    send(
      response,
      await accountingReportService.cashBook(
        params.branchId,
        query.accountId,
        query.from,
        query.to,
      ),
    );
  } catch (error) {
    next(error);
  }
};

const getBankBook: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof bookSchema>(response);
    send(
      response,
      await accountingReportService.bankBook(
        params.branchId,
        query.accountId,
        query.from,
        query.to,
      ),
    );
  } catch (error) {
    next(error);
  }
};

const getTrialBalance: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof asOnSchema>(response);
    send(response, await accountingReportService.trialBalance(params.branchId, query.date));
  } catch (error) {
    next(error);
  }
};

const getIncomeExpenditure: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof rangeSchema>(response);
    send(
      response,
      await accountingReportService.incomeExpenditure(params.branchId, query.from, query.to),
    );
  } catch (error) {
    next(error);
  }
};

const getReceiptsPayments: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof rangeSchema>(response);
    send(
      response,
      await accountingReportService.receiptsPayments(params.branchId, query.from, query.to),
    );
  } catch (error) {
    next(error);
  }
};

const getBalanceSheet: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof asOnSchema>(response);
    send(response, await accountingReportService.balanceSheet(params.branchId, query.date));
  } catch (error) {
    next(error);
  }
};

export {
  getBalanceSheet,
  getBankBook,
  getCashBook,
  getIncomeExpenditure,
  getLedgerReport,
  getReceiptsPayments,
  getTrialBalance,
};
