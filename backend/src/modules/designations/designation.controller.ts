import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { designationService } from "./designation.service";
import type {
  createDesignationSchema,
  designationParamsSchema,
  listDesignationsSchema,
  updateDesignationSchema,
} from "./designation.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listDesignationsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Designations retrieved successfully",
      data: await designationService.listDesignations(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};
const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createDesignationSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Designation created successfully",
      data: await designationService.createDesignation(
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
    const { params, body } = getValidatedRequest<typeof updateDesignationSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Designation updated successfully",
      data: await designationService.updateDesignation(
        params.designationId,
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
      const { params } = getValidatedRequest<typeof designationParamsSchema>(response);
      sendResponse(response, {
        statusCode: 200,
        message: `Designation ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await designationService.setDesignationStatus(
          params.designationId,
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
