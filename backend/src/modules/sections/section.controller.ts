import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { sectionClassTeacherService } from "./section-class-teacher.service";
import { createSection, listSections, setSectionStatus, updateSection } from "./section.service";
import type {
  createSectionSchema,
  listSectionsSchema,
  sectionParamsSchema,
  setClassTeacherSchema,
  updateSectionSchema,
} from "./section.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSectionsSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Sections retrieved successfully",
      data: await listSections(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createSectionSchema>(response);

    sendResponse(response, {
      statusCode: 201,
      message: "Section created successfully",
      data: await createSection(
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
    const { params, body } = getValidatedRequest<typeof updateSectionSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Section updated successfully",
      data: await updateSection(
        params.sectionId,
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
      const { params } = getValidatedRequest<typeof sectionParamsSchema>(response);

      sendResponse(response, {
        statusCode: 200,
        message: `Section ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setSectionStatus(
          params.sectionId,
          params.branchId,
          value,
          createAuditRequestContext(request, response),
        ),
      });
    } catch (error) {
      next(error);
    }
  };

const classTeacher: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof setClassTeacherSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message:
        body.employeeId === null
          ? "Class teacher removed successfully"
          : "Class teacher assigned successfully",
      data: await sectionClassTeacherService.setClassTeacher(
        params.sectionId,
        params.branchId,
        body.employeeId,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { classTeacher, create, list, status, update };
