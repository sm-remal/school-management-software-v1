import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { academicYearService } from "./academic-year.service";
import type {
  academicYearParamsSchema,
  createAcademicYearSchema,
  listAcademicYearsSchema,
  updateAcademicYearSchema,
} from "./academic-year.validation";

const listAcademicYears: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listAcademicYearsSchema>(response);
    const years = await academicYearService.listAcademicYears(params.branchId, query);
    sendResponse(response, {
      statusCode: 200,
      message: "Academic years retrieved successfully",
      data: years,
    });
  } catch (error) {
    next(error);
  }
};

const createAcademicYear: RequestHandler = async (request, response, next) => {
  try {
    const { body, params } = getValidatedRequest<typeof createAcademicYearSchema>(response);
    const year = await academicYearService.createAcademicYear(
      { ...body, branchId: params.branchId },
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 201,
      message: "Academic year created successfully",
      data: year,
    });
  } catch (error) {
    next(error);
  }
};

const updateAcademicYear: RequestHandler = async (request, response, next) => {
  try {
    const { body, params } = getValidatedRequest<typeof updateAcademicYearSchema>(response);
    const year = await academicYearService.updateAcademicYear(
      params.academicYearId,
      params.branchId,
      body,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Academic year updated successfully",
      data: year,
    });
  } catch (error) {
    next(error);
  }
};

const setCurrentAcademicYear: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof academicYearParamsSchema>(response);
    const year = await academicYearService.setCurrentAcademicYear(
      params.academicYearId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Current academic year updated successfully",
      data: year,
    });
  } catch (error) {
    next(error);
  }
};

const activateAcademicYear: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof academicYearParamsSchema>(response);
    const year = await academicYearService.setStatus(
      params.academicYearId,
      params.branchId,
      "ACTIVE",
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Academic year activated successfully",
      data: year,
    });
  } catch (error) {
    next(error);
  }
};

const deactivateAcademicYear: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof academicYearParamsSchema>(response);
    const year = await academicYearService.setStatus(
      params.academicYearId,
      params.branchId,
      "INACTIVE",
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Academic year deactivated successfully",
      data: year,
    });
  } catch (error) {
    next(error);
  }
};

export {
  activateAcademicYear,
  createAcademicYear,
  deactivateAcademicYear,
  listAcademicYears,
  setCurrentAcademicYear,
  updateAcademicYear,
};
