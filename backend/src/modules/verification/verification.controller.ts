import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendResponse } from "../../utility/sendResponse";
import { verificationService } from "./verification.service";
import type { verifySchema } from "./verification.validation";

const verify: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof verifySchema>(response);
    // A result can change (a later cancel), so it is never cached.
    response.setHeader("Cache-Control", "no-store");
    sendResponse(response, {
      statusCode: 200,
      message: "Document found",
      data: await verificationService.verify(query),
    });
  } catch (error) {
    next(error);
  }
};

export { verify };
