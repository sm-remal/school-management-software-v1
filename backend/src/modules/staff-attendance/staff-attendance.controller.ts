import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { staffAttendanceService } from "./staff-attendance.service";
import type {
  monthlyQuerySchema,
  saveSheetSchema,
  sheetQuerySchema,
} from "./staff-attendance.validation";

const getSheet: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof sheetQuerySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Staff attendance sheet retrieved successfully",
      data: await staffAttendanceService.getSheet(params.branchId, query.date),
    });
  } catch (error) {
    next(error);
  }
};

const getMonthly: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof monthlyQuerySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Staff attendance summary retrieved successfully",
      data: await staffAttendanceService.getMonthlySummary(params.branchId, query.month),
    });
  } catch (error) {
    next(error);
  }
};

const saveSheet: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof saveSheetSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Staff attendance saved",
      data: await staffAttendanceService.saveSheet(
        getAuthenticatedUser(response).id,
        params.branchId,
        {
          date: body.date,
          confirmHoliday: body.confirmHoliday,
          entries: body.entries.map((entry) => ({
            employeeId: entry.employeeId,
            status: entry.status,
            checkIn: entry.checkIn ?? null,
            checkOut: entry.checkOut ?? null,
            remarks: entry.remarks ?? null,
          })),
        },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { getMonthly, getSheet, saveSheet };
