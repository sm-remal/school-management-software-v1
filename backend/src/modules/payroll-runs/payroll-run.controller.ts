import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { payrollRunService } from "./payroll-run.service";
import type { listSchema, monthSchema, reasonSchema, submitSchema } from "./payroll-run.validation";

const listPayrollRuns: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof listSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll runs retrieved successfully",
      data: await payrollRunService.list(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const getPayrollRun: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof monthSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll retrieved successfully",
      data: await payrollRunService.detail(params.branchId, params.month),
    });
  } catch (error) {
    next(error);
  }
};

const calculatePayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof monthSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll calculated successfully",
      data: await payrollRunService.calculate(
        params.branchId,
        params.month,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deletePayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof monthSchema>(response);
    await payrollRunService.remove(
      params.branchId,
      params.month,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

// ---- step 5

const submitPayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof submitSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll submitted to Head Office",
      data: await payrollRunService.submit(
        params.branchId,
        params.month,
        body.note,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const withdrawPayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll submission withdrawn",
      data: await payrollRunService.withdraw(
        params.branchId,
        params.month,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const approvePayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof monthSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll approved",
      data: await payrollRunService.approve(
        params.branchId,
        params.month,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const returnPayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll returned to the branch",
      data: await payrollRunService.returnRun(
        params.branchId,
        params.month,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const revokePayrollRun: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reasonSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Payroll approval revoked",
      data: await payrollRunService.revoke(
        params.branchId,
        params.month,
        body.reason,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const listSubmittedPayrollRuns: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Submitted payrolls retrieved successfully",
      data: await payrollRunService.listSubmitted(),
    });
  } catch (error) {
    next(error);
  }
};

export {
  approvePayrollRun,
  calculatePayrollRun,
  deletePayrollRun,
  getPayrollRun,
  listPayrollRuns,
  listSubmittedPayrollRuns,
  returnPayrollRun,
  revokePayrollRun,
  submitPayrollRun,
  withdrawPayrollRun,
};
