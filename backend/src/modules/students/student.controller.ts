import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { sendPhoto } from "../../shared/storage/send-photo";
import { studentPhotoService } from "./student-photo.service";
import { studentService } from "./student.service";
import type {
  addGuardianSchema,
  listStudentsSchema,
  studentParamsSchema,
  updateEnrollmentSchema,
  updateGuardianSchema,
  updateStudentSchema,
} from "./student.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listStudentsSchema>(response);
    const result = await studentService.listStudents(params.branchId, query);
    sendResponse(response, {
      statusCode: 200,
      message: "Students retrieved successfully",
      data: result.items,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / query.pageSize),
      },
    });
  } catch (error) {
    next(error);
  }
};

const detail: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof studentParamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student retrieved successfully",
      data: await studentService.getForBranch(params.studentId, params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateStudentSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Student updated successfully",
      data: await studentService.updateStudent(
        params.studentId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const addGuardian: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof addGuardianSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Guardian added successfully",
      data: await studentService.addGuardian(
        params.studentId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateGuardian: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateGuardianSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Guardian updated successfully",
      data: await studentService.updateGuardian(
        params.studentId,
        params.branchId,
        params.guardianId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateEnrollment: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateEnrollmentSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Enrollment updated successfully",
      data: await studentService.updateEnrollment(
        params.studentId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const uploadPhoto: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof studentParamsSchema>(response);
    // singleImageUpload guarantees request.file is present.
    const file = request.file as Express.Multer.File;
    sendResponse(response, {
      statusCode: 200,
      message: "Student photo saved successfully",
      data: await studentPhotoService.setPhoto(
        params.studentId,
        params.branchId,
        { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removePhoto: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof studentParamsSchema>(response);
    await studentPhotoService.removePhoto(
      params.studentId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Student photo removed", data: null });
  } catch (error) {
    next(error);
  }
};

// Streams the photo after the same authentication, permission, and branch
// checks as the profile. The storage path is never sent to the client.
const photo: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof studentParamsSchema>(response);
    const file = await studentPhotoService.openPhoto(params.studentId, params.branchId);
    sendPhoto(request, response, next, file, "student-photo.webp");
  } catch (error) {
    next(error);
  }
};

export {
  addGuardian,
  detail,
  list,
  photo,
  removePhoto,
  update,
  updateEnrollment,
  updateGuardian,
  uploadPhoto,
};
