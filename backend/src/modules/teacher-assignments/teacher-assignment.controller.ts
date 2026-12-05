import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { teacherAssignmentService } from "./teacher-assignment.service";
import type {
  createTeacherAssignmentSchema,
  listTeacherAssignmentsSchema,
  listTeachersSchema,
  teacherAssignmentParamsSchema,
} from "./teacher-assignment.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listTeacherAssignmentsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Teacher assignments retrieved successfully",
      data: await teacherAssignmentService.listAssignments(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const teachers: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof listTeachersSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Teachers retrieved successfully",
      data: await teacherAssignmentService.listTeachers(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createTeacherAssignmentSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Teacher assigned successfully",
      data: await teacherAssignmentService.createAssignment(
        { ...body, branchId: params.branchId },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof teacherAssignmentParamsSchema>(response);
    await teacherAssignmentService.removeAssignment(
      params.assignmentId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Teacher assignment removed successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export { create, list, remove, teachers };
