import type { RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendAttachment } from "../../shared/storage/send-attachment";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { noticeService } from "./notice.service";
import type {
  createNoticeSchema,
  listNoticesSchema,
  noticeParamsSchema,
  noticeStatusSchema,
  updateNoticeSchema,
} from "./notice.validation";

const actor = (response: Response) => getAuthenticatedUser(response).id;

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listNoticesSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Notices retrieved successfully",
      data: await noticeService.list(actor(response), params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createNoticeSchema>(response);

    sendResponse(response, {
      statusCode: 201,
      message: "Notice saved as a draft",
      data: await noticeService.create(
        actor(response),
        params.branchId,
        { ...body, publishOn: body.publishOn ?? null, expiresOn: body.expiresOn ?? null },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateNoticeSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Notice updated",
      data: await noticeService.update(
        actor(response),
        params.branchId,
        params.noticeId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const changeStatus: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof noticeStatusSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Notice status changed",
      data: await noticeService.setStatus(
        actor(response),
        params.branchId,
        params.noticeId,
        body.action,
        createAuditRequestContext(request, response),
        body.sendSms,
      ),
    });
  } catch (error) {
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof noticeParamsSchema>(response);
    await noticeService.remove(
      actor(response),
      params.branchId,
      params.noticeId,
      createAuditRequestContext(request, response),
    );

    sendResponse(response, { statusCode: 200, message: "Notice deleted", data: null });
  } catch (error) {
    next(error);
  }
};

const downloadFile: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof noticeParamsSchema>(response);
    sendAttachment(
      request,
      response,
      next,
      await noticeService.openFile(actor(response), params.branchId, params.noticeId),
    );
  } catch (error) {
    next(error);
  }
};

const uploadFile: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof noticeParamsSchema>(response);
    // singleDocumentUpload (routes) guarantees request.file is present.
    const file = request.file as Express.Multer.File;

    sendResponse(response, {
      statusCode: 200,
      message: "File attached",
      data: await noticeService.setFile(
        actor(response),
        params.branchId,
        params.noticeId,
        { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removeFile: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof noticeParamsSchema>(response);
    await noticeService.removeFile(
      actor(response),
      params.branchId,
      params.noticeId,
      createAuditRequestContext(request, response),
    );

    sendResponse(response, { statusCode: 200, message: "File removed", data: null });
  } catch (error) {
    next(error);
  }
};

export { changeStatus, create, downloadFile, list, remove, removeFile, update, uploadFile };
