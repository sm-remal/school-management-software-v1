import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { createMedium, listMediums, setMediumStatus, updateMedium } from "./medium.service";
import type {
  createMediumSchema,
  listMediumsSchema,
  mediumParamsSchema,
  updateMediumSchema,
} from "./medium.validation";
const list: RequestHandler = async (_r, res, next) => {
  try {
    const { query } = getValidatedRequest<typeof listMediumsSchema>(res);
    sendResponse(res, {
      statusCode: 200,
      message: "Mediums retrieved successfully",
      data: await listMediums(query.status),
    });
  } catch (e) {
    next(e);
  }
};
const create: RequestHandler = async (req, res, next) => {
  try {
    const { body } = getValidatedRequest<typeof createMediumSchema>(res);
    sendResponse(res, {
      statusCode: 201,
      message: "Medium created successfully",
      data: await createMedium(body, createAuditRequestContext(req, res)),
    });
  } catch (e) {
    next(e);
  }
};
const update: RequestHandler = async (req, res, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateMediumSchema>(res);
    sendResponse(res, {
      statusCode: 200,
      message: "Medium updated successfully",
      data: await updateMedium(params.mediumId, body, createAuditRequestContext(req, res)),
    });
  } catch (e) {
    next(e);
  }
};
const status =
  (value: "ACTIVE" | "INACTIVE"): RequestHandler =>
  async (req, res, next) => {
    try {
      const { params } = getValidatedRequest<typeof mediumParamsSchema>(res);
      sendResponse(res, {
        statusCode: 200,
        message: `Medium ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setMediumStatus(params.mediumId, value, createAuditRequestContext(req, res)),
      });
    } catch (e) {
      next(e);
    }
  };
export { create, list, status, update };
