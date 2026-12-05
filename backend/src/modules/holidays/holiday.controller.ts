import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { holidayService } from "./holiday.service";
import type {
  checkSchema,
  createSchema,
  listSchema,
  paramsSchema,
  updateSchema,
} from "./holiday.validation";

const handle =
  (run: (request: Request, response: Response) => Promise<void>): RequestHandler =>
  async (request, response, next) => {
    try {
      await run(request, response);
    } catch (error) {
      next(error);
    }
  };

const list = handle(async (_request, response) => {
  const { query } = getValidatedRequest<typeof listSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Holidays retrieved successfully",
    data: await holidayService.listHolidays(query.year),
  });
});

const check = handle(async (_request, response) => {
  const { query } = getValidatedRequest<typeof checkSchema>(response);
  const reasons = await holidayService.reasonsOn(query.date, query.audience);
  sendResponse(response, {
    statusCode: 200,
    message: "Holiday check completed",
    data: { date: query.date.toISOString().slice(0, 10), isHoliday: reasons.length > 0, reasons },
  });
});

const create = handle(async (request, response) => {
  const { body } = getValidatedRequest<typeof createSchema>(response);
  sendResponse(response, {
    statusCode: 201,
    message: "Holiday added",
    data: await holidayService.createHoliday(
      getAuthenticatedUser(response).id,
      {
        title: body.title,
        description: body.description ?? null,
        startDate: body.startDate,
        endDate: body.endDate,
        isRecurring: body.isRecurring ?? false,
        appliesToStudents: body.appliesToStudents ?? true,
        appliesToTeachers: body.appliesToTeachers ?? true,
        appliesToStaff: body.appliesToStaff ?? true,
      },
      createAuditRequestContext(request, response),
    ),
  });
});

const update = handle(async (request, response) => {
  const { params, body } = getValidatedRequest<typeof updateSchema>(response);
  const changes = Object.fromEntries(
    Object.entries(body).filter(([, value]) => value !== undefined),
  );
  sendResponse(response, {
    statusCode: 200,
    message: "Holiday updated",
    data: await holidayService.updateHoliday(
      getAuthenticatedUser(response).id,
      params.holidayId,
      changes,
      createAuditRequestContext(request, response),
    ),
  });
});

const status = (value: "ACTIVE" | "INACTIVE") =>
  handle(async (request, response) => {
    const { params } = getValidatedRequest<typeof paramsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: value === "ACTIVE" ? "Holiday activated" : "Holiday deactivated",
      data: await holidayService.setHolidayStatus(
        getAuthenticatedUser(response).id,
        params.holidayId,
        value,
        createAuditRequestContext(request, response),
      ),
    });
  });

export { check, create, list, status, update };
