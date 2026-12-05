import type { RequestHandler } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { roleService } from "./role.service";
import type { createRoleSchema, roleParamsSchema, updateRoleSchema } from "./role.validation";

const list: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Roles retrieved successfully",
      data: await roleService.listRoles(),
    });
  } catch (error) {
    next(error);
  }
};

const permissions: RequestHandler = (_request, response) => {
  sendResponse(response, {
    statusCode: 200,
    message: "Permissions retrieved successfully",
    data: roleService.listPermissionGroups(),
  });
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createRoleSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Role created successfully",
      data: await roleService.createRole(
        getAuthenticatedUser(response).id,
        { ...body, description: body.description ?? null },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateRoleSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Role updated successfully",
      data: await roleService.updateRole(
        getAuthenticatedUser(response).id,
        params.roleId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const remove: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof roleParamsSchema>(response);
    await roleService.deleteRole(
      getAuthenticatedUser(response).id,
      params.roleId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Role deleted", data: null });
  } catch (error) {
    next(error);
  }
};

export { create, list, permissions, remove, update };
