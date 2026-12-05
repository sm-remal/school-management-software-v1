import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { departmentService } from "./department.service";
import type {
  createDepartmentSchema,
  departmentParamsSchema,
  listDepartmentsSchema,
  updateDepartmentSchema,
} from "./department.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listDepartmentsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Departments retrieved successfully",
      data: await departmentService.listDepartments(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};
const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createDepartmentSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Department created successfully",
      data: await departmentService.createDepartment(
        { branchId: params.branchId, ...body },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};
const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateDepartmentSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Department updated successfully",
      data: await departmentService.updateDepartment(
        params.departmentId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};
const status =
  (value: "ACTIVE" | "INACTIVE"): RequestHandler =>
  async (request, response, next) => {
    try {
      const { params } = getValidatedRequest<typeof departmentParamsSchema>(response);
      sendResponse(response, {
        statusCode: 200,
        message: `Department ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await departmentService.setDepartmentStatus(
          params.departmentId,
          params.branchId,
          value,
          createAuditRequestContext(request, response),
        ),
      });
    } catch (error) {
      next(error);
    }
  };
export { create, list, status, update };
