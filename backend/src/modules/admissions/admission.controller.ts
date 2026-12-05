import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { sendPhoto } from "../../shared/storage/send-photo";
import { admissionPhotoService } from "./admission-photo.service";
import { admissionService } from "./admission.service";
import type {
  admissionParamsSchema,
  createAdmissionSchema,
  enrollSchema,
  listAdmissionsSchema,
  rejectSchema,
  reviewSchema,
  updateAdmissionSchema,
} from "./admission.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listAdmissionsSchema>(response);
    const result = await admissionService.listAdmissions(params.branchId, query);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission applications retrieved successfully",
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
    const { params } = getValidatedRequest<typeof admissionParamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission application retrieved successfully",
      data: await admissionService.getForBranch(params.admissionId, params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createAdmissionSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Admission application created successfully",
      data: await admissionService.createAdmission(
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
    const { params, body } = getValidatedRequest<typeof updateAdmissionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission application updated successfully",
      data: await admissionService.updateAdmission(
        params.admissionId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const approve: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reviewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission application approved",
      data: await admissionService.approveAdmission(
        params.admissionId,
        params.branchId,
        body.remarks ?? null,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const reject: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof rejectSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission application rejected",
      data: await admissionService.rejectAdmission(
        params.admissionId,
        params.branchId,
        body.remarks,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const cancel: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof reviewSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Admission application cancelled",
      data: await admissionService.cancelAdmission(
        params.admissionId,
        params.branchId,
        body.remarks ?? null,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const enroll: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof enrollSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Student enrolled successfully",
      data: await admissionService.enrollAdmission(
        params.admissionId,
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
    const { params } = getValidatedRequest<typeof admissionParamsSchema>(response);
    // singleImageUpload guarantees request.file is present.
    const file = request.file as Express.Multer.File;
    sendResponse(response, {
      statusCode: 200,
      message: "Applicant photo saved successfully",
      data: await admissionPhotoService.setPhoto(
        params.admissionId,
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
    const { params } = getValidatedRequest<typeof admissionParamsSchema>(response);
    await admissionPhotoService.removePhoto(
      params.admissionId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Applicant photo removed", data: null });
  } catch (error) {
    next(error);
  }
};

const photo: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof admissionParamsSchema>(response);
    const file = await admissionPhotoService.openPhoto(params.admissionId, params.branchId);
    sendPhoto(request, response, next, file, "applicant-photo.webp");
  } catch (error) {
    next(error);
  }
};

export {
  approve,
  cancel,
  create,
  detail,
  enroll,
  list,
  photo,
  reject,
  removePhoto,
  update,
  uploadPhoto,
};
