import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { salaryPaymentService } from "./salary-payment.service";
import type {
  branchSchema,
  payslipsSchema,
  paySchema,
  reverseSchema,
} from "./salary-payment.validation";

const paySalaries: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof paySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salaries recorded as paid",
      data: await salaryPaymentService.pay(
        params.branchId,
        params.month,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const reverseSalaryPayment: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reverseSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary payment reversed",
      data: await salaryPaymentService.reverse(
        params.branchId,
        params.paymentId,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const listEmployeePayslips: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof payslipsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payslips retrieved successfully",
      data: await salaryPaymentService.payslips(params.branchId, params.employeeId),
    });
  } catch (error) {
    next(error);
  }
};

const listPayableRuns: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Approved payrolls retrieved successfully",
      data: await salaryPaymentService.payableRuns(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

export { listEmployeePayslips, listPayableRuns, paySalaries, reverseSalaryPayment };
