import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { examDueService } from "../exam-dues/exam-due.service";
import type { AnnualSheet } from "./annual-result.interface";
import { annualResultService } from "./annual-result.service";
import type { annualSchema, promotionSchema, unpublishSchema } from "./annual-result.validation";

// Every sheet goes out with each student's dues state (Phase 8 step 7), so the
// screen can mark withheld results and offer a waiver.
const withDues = async (branchId: string, sheet: Promise<AnnualSheet>) =>
  examDueService.withAnnualDues(branchId, await sheet);

const getAnnualResults: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof annualSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Annual results retrieved successfully",
      data: await withDues(params.branchId, annualResultService.getSheet(params.branchId, params)),
    });
  } catch (error) {
    next(error);
  }
};

const calculateAnnualResults: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof annualSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Annual results calculated successfully",
      data: await withDues(
        params.branchId,
        annualResultService.calculate(
          params.branchId,
          params,
          createAuditRequestContext(request, response),
        ),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const publishAnnualResults: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof annualSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Annual results published successfully",
      data: await withDues(
        params.branchId,
        annualResultService.publish(
          params.branchId,
          params,
          createAuditRequestContext(request, response),
        ),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const unpublishAnnualResults: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof unpublishSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Annual results unpublished successfully",
      data: await withDues(
        params.branchId,
        annualResultService.unpublish(
          params.branchId,
          params,
          body.reason,
          createAuditRequestContext(request, response),
        ),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const approvePromotion: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof promotionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Promotion approved successfully",
      data: await withDues(
        params.branchId,
        annualResultService.approvePromotion(
          params.branchId,
          params,
          params.studentId,
          body.reason,
          createAuditRequestContext(request, response),
        ),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const withdrawPromotion: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof promotionSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Promotion approval withdrawn successfully",
      data: await withDues(
        params.branchId,
        annualResultService.withdrawPromotion(
          params.branchId,
          params,
          params.studentId,
          body.reason,
          createAuditRequestContext(request, response),
        ),
      ),
    });
  } catch (error) {
    next(error);
  }
};

export {
  approvePromotion,
  calculateAnnualResults,
  getAnnualResults,
  publishAnnualResults,
  unpublishAnnualResults,
  withdrawPromotion,
};
