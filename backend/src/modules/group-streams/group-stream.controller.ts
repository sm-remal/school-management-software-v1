import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import {
  createGroupStream,
  listGroupStreams,
  setGroupStreamStatus,
  updateGroupStream,
} from "./group-stream.service";
import type {
  createGroupStreamSchema,
  groupStreamParamsSchema,
  listGroupStreamsSchema,
  updateGroupStreamSchema,
} from "./group-stream.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof listGroupStreamsSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Groups and streams retrieved successfully",
      data: await listGroupStreams(query.status),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createGroupStreamSchema>(response);

    sendResponse(response, {
      statusCode: 201,
      message: "Group or stream created successfully",
      data: await createGroupStream(body, createAuditRequestContext(request, response)),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateGroupStreamSchema>(response);

    sendResponse(response, {
      statusCode: 200,
      message: "Group or stream updated successfully",
      data: await updateGroupStream(
        params.groupStreamId,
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
      const { params } = getValidatedRequest<typeof groupStreamParamsSchema>(response);

      sendResponse(response, {
        statusCode: 200,
        message: `Group or stream ${value === "ACTIVE" ? "activated" : "deactivated"} successfully`,
        data: await setGroupStreamStatus(
          params.groupStreamId,
          value,
          createAuditRequestContext(request, response),
        ),
      });
    } catch (error) {
      next(error);
    }
  };
export { create, list, status, update };
