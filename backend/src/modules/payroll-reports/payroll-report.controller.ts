import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { payrollReportService } from "./payroll-report.service";
import type {
  advancesSchema,
  allSchema,
  componentSchema,
  employeeSchema,
  monthlySchema,
  paymentsSchema,
  yearlySchema,
} from "./payroll-report.validation";

const send = (response: Parameters<RequestHandler>[1], data: unknown) =>
  sendResponse(response, {
    statusCode: 200,
    message: "Payroll report retrieved successfully",
    data,
  });

const getMonthlyPayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof monthlySchema>(response);
    send(response, await payrollReportService.monthly(params.branchId, query.month));
  } catch (error) {
    next(error);
  }
};

const getYearlyPayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof yearlySchema>(response);
    send(response, await payrollReportService.yearly(params.branchId, query.year));
  } catch (error) {
    next(error);
  }
};

const getComponentPayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof componentSchema>(response);
    send(
      response,
      await payrollReportService.component(params.branchId, query.year, query.component),
    );
  } catch (error) {
    next(error);
  }
};

const getEmployeePayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof employeeSchema>(response);
    send(
      response,
      await payrollReportService.employee(params.branchId, params.employeeId, query.year),
    );
  } catch (error) {
    next(error);
  }
};

const getPaymentPayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof paymentsSchema>(response);
    send(response, await payrollReportService.payments(params.branchId, query.from, query.to));
  } catch (error) {
    next(error);
  }
};

const getAdvancePayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof advancesSchema>(response);
    send(response, await payrollReportService.advances(params.branchId, query.year));
  } catch (error) {
    next(error);
  }
};

const getAllBranchesPayrollReport: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof allSchema>(response);
    send(response, await payrollReportService.all(query.month));
  } catch (error) {
    next(error);
  }
};

export {
  getAdvancePayrollReport,
  getAllBranchesPayrollReport,
  getComponentPayrollReport,
  getEmployeePayrollReport,
  getMonthlyPayrollReport,
  getPaymentPayrollReport,
  getYearlyPayrollReport,
};
