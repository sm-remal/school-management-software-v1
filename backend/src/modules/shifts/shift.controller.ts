import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { createShift, listShifts, setShiftStatus, updateShift } from "./shift.service";
import type {
  createShiftSchema,
  listShiftsSchema,
  shiftParamsSchema,
  updateShiftSchema,
} from "./shift.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listShiftsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Shifts retrieved successfully",
      data: await listShifts(params.branchId, query.status),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createShiftSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Shift created successfully",
      data: await createShift(
        { ...body, branchId: params.branchId },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateShiftSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Shift updated successfully",
      data: await updateShift(
        params.shiftId,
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
      const { params } = getValidatedRequest<typeof shiftParamsSchema>(response);
      sendResponse(response, {
        statusCode: 200,
        message: `Shift ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setShiftStatus(
          params.shiftId,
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
