import type { Request, RequestHandler, Response } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import type { CardHolder } from "./id-card.interface";
import { idCardService } from "./id-card.service";
import type {
  listEmployeesSchema,
  listStudentsSchema,
  printEmployeesSchema,
  printStudentsSchema,
  replaceSchema,
} from "./id-card.validation";

const handle =
  (
    statusCode: number,
    message: string,
    run: (request: Request, response: Response) => Promise<unknown>,
  ): RequestHandler =>
  async (request, response, next) => {
    try {
      sendResponse(response, { statusCode, message, data: await run(request, response) });
    } catch (error) {
      next(error);
    }
  };

const listStudentCards = handle(200, "Student ID cards retrieved", async (_request, response) => {
  const { params, query } = getValidatedRequest<typeof listStudentsSchema>(response);
  return idCardService.listStudents(params.branchId, query);
});

const listEmployeeCards = handle(200, "Staff ID cards retrieved", async (_request, response) => {
  const { params } = getValidatedRequest<typeof listEmployeesSchema>(response);
  return idCardService.listEmployees(params.branchId);
});

const printStudentCards = handle(
  200,
  "Student ID cards ready to print",
  async (request, response) => {
    const { params, body } = getValidatedRequest<typeof printStudentsSchema>(response);
    return idCardService.printStudents(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
  },
);

const printEmployeeCards = handle(
  200,
  "Staff ID cards ready to print",
  async (request, response) => {
    const { params, body } = getValidatedRequest<typeof printEmployeesSchema>(response);
    return idCardService.printEmployees(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
  },
);

const replaceCard = (holderType: CardHolder) =>
  handle(201, "ID card replaced", async (request, response) => {
    const { params, body } = getValidatedRequest<typeof replaceSchema>(response);
    return idCardService.replace(
      params.branchId,
      holderType,
      params.cardId,
      body.reason,
      createAuditRequestContext(request, response),
    );
  });

export { listEmployeeCards, listStudentCards, printEmployeeCards, printStudentCards, replaceCard };
