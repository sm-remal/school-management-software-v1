import type { RequestHandler } from "express";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendPhoto } from "../../shared/storage/send-photo";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { organizationService } from "./organization.service";
import type { updateOrganizationSchema } from "./organization.validation";

const getOrganization: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Organization profile retrieved successfully",
      data: await organizationService.getProfile(),
    });
  } catch (error) {
    next(error);
  }
};

const updateOrganization: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof updateOrganizationSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Organization profile updated successfully",
      data: await organizationService.updateProfile(
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

// Public (no sign-in), for the document check page: only the name and whether
// there is a logo. The logo already prints on every certificate and card.
const getPublicOrganization: RequestHandler = async (_request, response, next) => {
  try {
    const profile = await organizationService.getProfile();
    sendResponse(response, {
      statusCode: 200,
      message: "Organization retrieved successfully",
      data: { name: profile.name, hasLogo: profile.hasLogo, logoVersion: profile.logoVersion },
    });
  } catch (error) {
    next(error);
  }
};

const getLogo: RequestHandler = async (request, response, next) => {
  try {
    sendPhoto(request, response, next, await organizationService.openLogo(), "logo.webp");
  } catch (error) {
    next(error);
  }
};

const uploadLogo: RequestHandler = async (request, response, next) => {
  try {
    // singleImageUpload guarantees request.file is present.
    const file = request.file as Express.Multer.File;
    sendResponse(response, {
      statusCode: 200,
      message: "Logo saved successfully",
      data: await organizationService.setLogo(
        { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removeLogo: RequestHandler = async (request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Logo removed",
      data: await organizationService.removeLogo(createAuditRequestContext(request, response)),
    });
  } catch (error) {
    next(error);
  }
};

export {
  getLogo,
  getOrganization,
  getPublicOrganization,
  removeLogo,
  updateOrganization,
  uploadLogo,
};
