import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { salarySetupService } from "./salary-setup.service";
import type {
  componentParamsSchema,
  createComponentSchema,
  createPayScaleSchema,
  payScaleDetailSchema,
  payScaleParamsSchema,
  setValuesSchema,
  updateComponentSchema,
  updatePayScaleSchema,
  valueParamsSchema,
} from "./salary-setup.validation";

const listSalaryComponents: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Salary components retrieved successfully",
      data: await salarySetupService.listComponents(),
    });
  } catch (error) {
    next(error);
  }
};

const createSalaryComponent: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createComponentSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Salary component created successfully",
      data: await salarySetupService.createComponent(
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateSalaryComponent: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateComponentSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary component updated successfully",
      data: await salarySetupService.updateComponent(
        params.componentId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteSalaryComponent: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof componentParamsSchema>(response);
    await salarySetupService.deleteComponent(
      params.componentId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Salary component deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const listPayScales: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Pay scales retrieved successfully",
      data: await salarySetupService.listPayScales(),
    });
  } catch (error) {
    next(error);
  }
};

const createPayScale: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createPayScaleSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Pay scale created successfully",
      data: await salarySetupService.createPayScale(
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updatePayScale: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updatePayScaleSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Pay scale updated successfully",
      data: await salarySetupService.updatePayScale(
        params.structureId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deletePayScale: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof payScaleParamsSchema>(response);
    await salarySetupService.deletePayScale(
      params.structureId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Pay scale deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

const getPayScale: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof payScaleDetailSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Pay scale retrieved successfully",
      data: await salarySetupService.getPayScale(params.structureId, query.date),
    });
  } catch (error) {
    next(error);
  }
};

const setPayScaleValues: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof setValuesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Salary values saved successfully",
      data: await salarySetupService.setValues(
        params.structureId,
        body.effectiveFrom,
        body.values,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteSalaryValue: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof valueParamsSchema>(response);
    await salarySetupService.deleteValue(
      params.valueId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Salary value deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export {
  createPayScale,
  createSalaryComponent,
  deletePayScale,
  deleteSalaryComponent,
  deleteSalaryValue,
  getPayScale,
  listPayScales,
  listSalaryComponents,
  setPayScaleValues,
  updatePayScale,
  updateSalaryComponent,
};
