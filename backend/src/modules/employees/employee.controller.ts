import type { RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { requestGrants } from "../../middlewares/request-grants";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendPhoto } from "../../shared/storage/send-photo";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { employeePhotoService } from "./employee-photo.service";
import { employeeService } from "./employee.service";
import type {
  createEmployeeSchema,
  employeeParamsSchema,
  listEmployeesSchema,
  updateEmployeeSchema,
} from "./employee.validation";

// True when the signed-in user holds employees.update for the branch.
const canChange = async (response: Response, branchId: string): Promise<boolean> => {
  const scope = (await requestGrants(response, getAuthenticatedUser(response).id)).scopeFor(
    "employees.update",
  );
  return scope.kind === "all" || scope.branchIds.includes(branchId);
};

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listEmployeesSchema>(response);
    const result = await employeeService.listEmployees(params.branchId, query);
    sendResponse(response, {
      statusCode: 200,
      message: "Employees retrieved successfully",
      // Lists never carry the full NID or account number.
      data: result.items.map((item) => employeeService.viewOf(item, false)),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / query.pageSize),
      },
    });
  } catch (error) {
    next(error);
  }
};

const detail: RequestHandler = async (_request, response, next) => {
  // The full NID and account number only for users who may change the employee.
  try {
    const { params } = getValidatedRequest<typeof employeeParamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Employee retrieved successfully",
      data: employeeService.viewOf(
        await employeeService.getForBranch(params.employeeId, params.branchId),
        await canChange(response, params.branchId),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createEmployeeSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Employee created successfully",
      // The creator just typed the numbers, so they are shown in full.
      data: employeeService.viewOf(
        await employeeService.createEmployee(
          { ...body, branchId: params.branchId },
          createAuditRequestContext(request, response),
        ),
        true,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateEmployeeSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Employee updated successfully",
      data: employeeService.viewOf(
        await employeeService.updateEmployee(
          params.employeeId,
          params.branchId,
          body,
          createAuditRequestContext(request, response),
        ),
        true,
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
      const { params } = getValidatedRequest<typeof employeeParamsSchema>(response);
      sendResponse(response, {
        statusCode: 200,
        message: `Employee ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: employeeService.viewOf(
          await employeeService.setEmployeeStatus(
            params.employeeId,
            params.branchId,
            value,
            createAuditRequestContext(request, response),
          ),
          false,
        ),
      });
    } catch (error) {
      next(error);
    }
  };

const uploadPhoto: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof employeeParamsSchema>(response);
    // singleImageUpload guarantees request.file is present.
    const file = request.file as Express.Multer.File;
    sendResponse(response, {
      statusCode: 200,
      message: "Employee photo saved successfully",
      data: await employeePhotoService.setPhoto(
        params.employeeId,
        params.branchId,
        { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removePhoto: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof employeeParamsSchema>(response);
    await employeePhotoService.removePhoto(
      params.employeeId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Employee photo removed", data: null });
  } catch (error) {
    next(error);
  }
};

// Streams the photo after the same checks as the employee record. The storage
// path is never sent to the client.
const photo: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof employeeParamsSchema>(response);
    const file = await employeePhotoService.openPhoto(params.employeeId, params.branchId);
    sendPhoto(request, response, next, file, "employee-photo.webp");
  } catch (error) {
    next(error);
  }
};

export { create, detail, list, photo, removePhoto, status, update, uploadPhoto };
