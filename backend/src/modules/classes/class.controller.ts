import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { createClass, listClasses, setClassStatus, updateClass } from "./class.service";
import type {
  classParamsSchema,
  createClassSchema,
  listClassesSchema,
  updateClassSchema,
} from "./class.validation";
const list: RequestHandler = async (_r, res, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listClassesSchema>(res);
    sendResponse(res, {
      statusCode: 200,
      message: "Classes retrieved successfully",
      data: await listClasses(params.branchId, query.status),
    });
  } catch (e) {
    next(e);
  }
};
const create: RequestHandler = async (req, res, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createClassSchema>(res);
    sendResponse(res, {
      statusCode: 201,
      message: "Class created successfully",
      data: await createClass(
        { ...body, branchId: params.branchId },
        createAuditRequestContext(req, res),
      ),
    });
  } catch (e) {
    next(e);
  }
};
const update: RequestHandler = async (req, res, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateClassSchema>(res);
    sendResponse(res, {
      statusCode: 200,
      message: "Class updated successfully",
      data: await updateClass(
        params.classId,
        params.branchId,
        body,
        createAuditRequestContext(req, res),
      ),
    });
  } catch (e) {
    next(e);
  }
};
const status =
  (value: "ACTIVE" | "INACTIVE"): RequestHandler =>
  async (req, res, next) => {
    try {
      const { params } = getValidatedRequest<typeof classParamsSchema>(res);
      sendResponse(res, {
        statusCode: 200,
        message: `Class ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setClassStatus(
          params.classId,
          params.branchId,
          value,
          createAuditRequestContext(req, res),
        ),
      });
    } catch (e) {
      next(e);
    }
  };
export { create, list, update, status };
