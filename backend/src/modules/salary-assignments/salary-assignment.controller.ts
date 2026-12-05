import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { salaryAssignmentService } from "./salary-assignment.service";
import type {
  assignManySchema,
  assignmentParamsSchema,
  assignSchema,
  employeeSalarySchema,
  overviewSchema,
} from "./salary-assignment.validation";

const getSalaryOverview: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof overviewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Employee salaries retrieved successfully",
      data: await salaryAssignmentService.overview(params.branchId, query.date),
    });
  } catch (error) {
    next(error);
  }
};

const getEmployeeSalary: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof employeeSalarySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Employee salary retrieved successfully",
      data: await salaryAssignmentService.employeeSalary(
        params.branchId,
        params.employeeId,
        query.date,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const previewSalaryAssignment: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof assignSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary preview calculated successfully",
      data: await salaryAssignmentService.preview(params.branchId, params.employeeId, body),
    });
  } catch (error) {
    next(error);
  }
};

const assignSalary: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof assignSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary assigned successfully",
      data: await salaryAssignmentService.assign(
        params.branchId,
        params.employeeId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const assignSalaryToMany: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof assignManySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salaries assigned successfully",
      data: await salaryAssignmentService.assignMany(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteSalaryAssignment: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof assignmentParamsSchema>(response);
    await salaryAssignmentService.deleteAssignment(
      params.branchId,
      params.assignmentId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Salary assignment deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export {
  assignSalary,
  assignSalaryToMany,
  deleteSalaryAssignment,
  getEmployeeSalary,
  getSalaryOverview,
  previewSalaryAssignment,
};
