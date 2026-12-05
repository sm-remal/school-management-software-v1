import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { studentSubjectService } from "./student-subject.service";
import type { optionsSchema, saveSectionSchema, sectionSchema } from "./student-subject.validation";

const getStudentSubjectOptions: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof optionsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Years and sections retrieved successfully",
      data: await studentSubjectService.listOptions(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const getSectionSubjects: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof sectionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student subject choices retrieved successfully",
      data: await studentSubjectService.getSection(params.branchId, params.sectionId),
    });
  } catch (error) {
    next(error);
  }
};

const saveSectionSubjects: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof saveSectionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student subject choices saved successfully",
      data: await studentSubjectService.saveSection(
        params.branchId,
        params.sectionId,
        body.students,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export { getSectionSubjects, getStudentSubjectOptions, saveSectionSubjects };
