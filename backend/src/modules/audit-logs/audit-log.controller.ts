import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getAuthorizedBranchScope } from "../../middlewares/branch-access";
import { requestGrants } from "../../middlewares/request-grants";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { auditLogViewer, createAuditRequestContext, HISTORY_PAGE_SIZE } from "./audit-log.service";
import type {
  employeeHistorySchema,
  exportAuditLogsSchema,
  listAuditLogsSchema,
  studentHistorySchema,
} from "./audit-log.validation";

const listAuditLogs: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof listAuditLogsSchema>(response);
    const result = await auditLogViewer.list(getAuthorizedBranchScope(response), query);
    sendResponse(response, {
      statusCode: 200,
      message: "Audit records retrieved successfully",
      data: result.items,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / query.pageSize),
        from: query.from,
        to: query.to,
      },
    });
  } catch (error) {
    next(error);
  }
};

const auditLogOptions: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Audit filter options retrieved successfully",
      data: await auditLogViewer.options(getAuthorizedBranchScope(response)),
    });
  } catch (error) {
    next(error);
  }
};

const exportAuditLogs: RequestHandler = async (request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof exportAuditLogsSchema>(response);
    const { csv } = await auditLogViewer.exportCsv(
      getAuthorizedBranchScope(response),
      query,
      createAuditRequestContext(request, response),
    );
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="audit-log-${query.from}-to-${query.to}.csv"`,
    );
    response.setHeader("Cache-Control", "no-store");
    response.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};

// The History tab: the audit records of one student or employee.
const historyHandler =
  (kind: "STUDENT" | "EMPLOYEE"): RequestHandler =>
  async (_request, response, next) => {
    try {
      const user = getAuthenticatedUser(response);
      const grants = await requestGrants(response, user.id);
      const { params, query } = getValidatedRequest<
        typeof studentHistorySchema | typeof employeeHistorySchema
      >(response);
      const id = "studentId" in params ? params.studentId : params.employeeId;
      const result = await auditLogViewer.history(
        {
          audit: getAuthorizedBranchScope(response),
          record: grants.scopeFor(kind === "STUDENT" ? "students.read" : "employees.read"),
        },
        { kind, id },
        query.page,
      );
      sendResponse(response, {
        statusCode: 200,
        message: "History retrieved successfully",
        data: result.items,
        meta: {
          page: query.page,
          pageSize: HISTORY_PAGE_SIZE,
          total: result.total,
          totalPages: Math.ceil(result.total / HISTORY_PAGE_SIZE),
        },
      });
    } catch (error) {
      next(error);
    }
  };

const studentHistory = historyHandler("STUDENT");
const employeeHistory = historyHandler("EMPLOYEE");

export { auditLogOptions, employeeHistory, exportAuditLogs, listAuditLogs, studentHistory };
