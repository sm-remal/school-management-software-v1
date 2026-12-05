import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { createClassSubject, listClassSubjects, updateClassSubject } from "./class-subject.service";
import type {
  createClassSubjectSchema,
  listClassSubjectsSchema,
  updateClassSubjectSchema,
} from "./class-subject.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listClassSubjectsSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Class subject assignments retrieved successfully",
      data: await listClassSubjects(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createClassSubjectSchema>(response);

    sendResponse(response, {
      statusCode: 201,
      message: "Subject assigned to class successfully",
      data: await createClassSubject(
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
    const { params, body } = getValidatedRequest<typeof updateClassSubjectSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Class subject assignment updated successfully",
      data: await updateClassSubject(
        params.classSubjectId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { create, list, update };
