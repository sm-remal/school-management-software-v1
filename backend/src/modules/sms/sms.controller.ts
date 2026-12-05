import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { smsService } from "./sms.service";
import type {
  branchSchema,
  bulkPreviewSchema,
  bulkSendSchema,
  campaignSchema,
  duesRemindersSchema,
  listSchema,
  messageSchema,
  templateSchema,
  testSchema,
} from "./sms.validation";

// SMS step 12a. See docs/SMS.md.

const listTemplates: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "SMS templates",
      data: await smsService.templates(),
    });
  } catch (error) {
    next(error);
  }
};

const updateTemplate: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof templateSchema>(response);
    const data = await smsService.updateTemplate(
      params.event,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "SMS template saved", data });
  } catch (error) {
    next(error);
  }
};

const getStatus: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "SMS status",
      data: await smsService.status(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const listMessages: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSchema>(response);
    const data = await smsService.list(params.branchId, query);
    sendResponse(response, { statusCode: 200, message: "SMS log", data });
  } catch (error) {
    next(error);
  }
};

const sendTest: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof testSchema>(response);
    const data = await smsService.sendTest(
      params.branchId,
      body.phone,
      body.body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Test SMS queued", data });
  } catch (error) {
    next(error);
  }
};

const retryMessage: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof messageSchema>(response);
    const data = await smsService.retry(
      params.branchId,
      params.messageId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "SMS queued again", data });
  } catch (error) {
    next(error);
  }
};

const cancelMessage: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof messageSchema>(response);
    const data = await smsService.cancel(
      params.branchId,
      params.messageId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "SMS cancelled", data });
  } catch (error) {
    next(error);
  }
};

const sendDuesReminders: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof duesRemindersSchema>(response);
    const { send, ...filter } = body;
    const data = await smsService.duesReminders(
      params.branchId,
      filter,
      send,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: send ? "Dues reminders queued" : "Dues reminders counted",
      data,
    });
  } catch (error) {
    next(error);
  }
};

const previewBulk: RequestHandler = async (_request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof bulkPreviewSchema>(response);
    const data = await smsService.bulkPreview(params.branchId, body.audience, body.body);
    sendResponse(response, { statusCode: 200, message: "Bulk SMS counted", data });
  } catch (error) {
    next(error);
  }
};

const sendBulk: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof bulkSendSchema>(response);
    const data = await smsService.bulkSend(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 201, message: "Bulk SMS queued", data });
  } catch (error) {
    next(error);
  }
};

const listCampaigns: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchSchema>(response);
    const data = await smsService.campaigns(params.branchId);
    sendResponse(response, { statusCode: 200, message: "Bulk SMS sent before", data });
  } catch (error) {
    next(error);
  }
};

const cancelCampaign: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof campaignSchema>(response);
    const data = await smsService.cancelCampaign(
      params.branchId,
      params.campaignId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Waiting messages cancelled", data });
  } catch (error) {
    next(error);
  }
};

export {
  cancelCampaign,
  cancelMessage,
  getStatus,
  listCampaigns,
  listMessages,
  listTemplates,
  previewBulk,
  retryMessage,
  sendBulk,
  sendDuesReminders,
  sendTest,
  updateTemplate,
};
