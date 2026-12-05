import type { RequestHandler } from "express";
import { getAuthorizedBranchScope } from "../../middlewares/branch-access";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { branchService } from "./branch.service";
import type {
  branchParamsSchema,
  createBranchSchema,
  listBranchesSchema,
  updateBranchSchema,
} from "./branch.validation";

const listBranches: RequestHandler = async (_request, response, next) => {
  try {
    const { query } = getValidatedRequest<typeof listBranchesSchema>(response);
    const branches = await branchService.listBranches(getAuthorizedBranchScope(response), query);

    sendResponse(response, {
      statusCode: 200,
      message: "Branches retrieved successfully",
      data: branches,
    });
  } catch (error) {
    next(error);
  }
};

const getBranch: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchParamsSchema>(response);
    const branch = await branchService.getBranch(
      params.branchId,
      getAuthorizedBranchScope(response),
    );

    sendResponse(response, {
      statusCode: 200,
      message: "Branch retrieved successfully",
      data: branch,
    });
  } catch (error) {
    next(error);
  }
};

const createBranch: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createBranchSchema>(response);
    const branch = await branchService.createBranch(
      body,
      createAuditRequestContext(request, response),
    );

    sendResponse(response, {
      statusCode: 201,
      message: "Branch created successfully",
      data: branch,
    });
  } catch (error) {
    next(error);
  }
};

const updateBranch: RequestHandler = async (request, response, next) => {
  try {
    const { body, params } = getValidatedRequest<typeof updateBranchSchema>(response);
    const branch = await branchService.updateBranch(
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );

    sendResponse(response, {
      statusCode: 200,
      message: "Branch updated successfully",
      data: branch,
    });
  } catch (error) {
    next(error);
  }
};

const activateBranch: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchParamsSchema>(response);
    const branch = await branchService.setBranchStatus(
      params.branchId,
      "ACTIVE",
      createAuditRequestContext(request, response),
    );

    sendResponse(response, {
      statusCode: 200,
      message: "Branch activated successfully",
      data: branch,
    });
  } catch (error) {
    next(error);
  }
};

const deactivateBranch: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof branchParamsSchema>(response);
    const branch = await branchService.setBranchStatus(
      params.branchId,
      "INACTIVE",
      createAuditRequestContext(request, response),
    );

    sendResponse(response, {
      statusCode: 200,
      message: "Branch deactivated successfully",
      data: branch,
    });
  } catch (error) {
    next(error);
  }
};

export { activateBranch, createBranch, deactivateBranch, getBranch, listBranches, updateBranch };
