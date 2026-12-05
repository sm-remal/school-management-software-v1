import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { attendanceService } from "./attendance.service";
import type {
  alertsSchema,
  monthlyReportSchema,
  saveSheetSchema,
  sheetQuerySchema,
  studentReportSchema,
} from "./attendance.validation";
import { attendanceReportService } from "./attendance-report.service";

const getSheet: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof sheetQuerySchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Attendance sheet retrieved successfully",
      data: await attendanceService.getSheet(params.branchId, query.sectionId, query.date),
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
      message: "Attendance saved",
      data: await attendanceService.saveSheet(
        getAuthenticatedUser(response).id,
        params.branchId,
        {
          sectionId: body.sectionId,
          date: body.date,
          confirmHoliday: body.confirmHoliday,
          entries: body.entries.map((entry) => ({ ...entry, remarks: entry.remarks ?? null })),
        },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

// ----------------------------------------------------------------- reports
// Read-only; see docs/ATTENDANCE.md, "Reports".

const reportMessage = "Attendance report retrieved successfully";

const monthlyReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof monthlyReportSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: reportMessage,
      data: await attendanceReportService.monthlyReport(
        params.branchId,
        query.sectionId,
        query.month,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const alerts: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof alertsSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: reportMessage,
      data: await attendanceReportService.alerts(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const studentReport: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof studentReportSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: reportMessage,
      data: await attendanceReportService.studentReport(
        params.branchId,
        params.studentId,
        query.academicYearId,
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { alerts, getSheet, monthlyReport, saveSheet, studentReport };
