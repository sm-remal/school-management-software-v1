import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { createSubject, listSubjects, setSubjectStatus, updateSubject } from "./subject.service";
import type {
  createSubjectSchema,
  listSubjectsSchema,
  subjectParamsSchema,
  updateSubjectSchema,
} from "./subject.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSubjectsSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Subjects retrieved successfully",
      data: await listSubjects(params.branchId, query.status),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createSubjectSchema>(response);

    sendResponse(response, {
      statusCode: 201,
      message: "Subject created successfully",
      data: await createSubject(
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
    const { params, body } = getValidatedRequest<typeof updateSubjectSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Subject updated successfully",
      data: await updateSubject(
        params.subjectId,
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
      const { params } = getValidatedRequest<typeof subjectParamsSchema>(response);

      sendResponse(response, {
        statusCode: 200,
        message: `Subject ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setSubjectStatus(
          params.subjectId,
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
