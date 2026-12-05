import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import type { UserStatus } from "./user.interface";
import { userService } from "./user.service";
import type {
  createUserSchema,
  grantParamsSchema,
  grantRoleSchema,
  linkableEmployeesSchema,
  linkEmployeeSchema,
  listUsersSchema,
  setBranchesSchema,
  updateUserSchema,
  userParamsSchema,
} from "./user.validation";

type Handler = (request: Request, response: Response, actorId: string) => Promise<void>;

// Wraps a handler with the signed-in actor and error forwarding.
const withActor =
  (handler: Handler): RequestHandler =>
  async (request, response, next) => {
    try {
      await handler(request, response, getAuthenticatedUser(response).id);
    } catch (error) {
      next(error);
    }
  };

const list = withActor(async (_request, response, actorId) => {
  const { query } = getValidatedRequest<typeof listUsersSchema>(response);
  const result = await userService.listUsers(actorId, query);
  sendResponse(response, {
    statusCode: 200,
    message: "Users retrieved successfully",
    data: result.items,
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / query.pageSize),
    },
  });
});

const roles = withActor(async (_request, response) => {
  sendResponse(response, {
    statusCode: 200,
    message: "Roles retrieved successfully",
    data: await userService.listRoles(),
  });
});

const linkableEmployees = withActor(async (_request, response, actorId) => {
  const { query } = getValidatedRequest<typeof linkableEmployeesSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Employees retrieved successfully",
    data: await userService.listLinkableEmployees(actorId, query.branchId, query.search),
  });
});

const detail = withActor(async (_request, response, actorId) => {
  const { params } = getValidatedRequest<typeof userParamsSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "User retrieved successfully",
    data: await userService.getUser(actorId, params.userId),
  });
});

const create = withActor(async (request, response, actorId) => {
  const { body } = getValidatedRequest<typeof createUserSchema>(response);
  const result = await userService.createUser(
    actorId,
    { ...body, email: body.email ?? null, phone: body.phone ?? null },
    createAuditRequestContext(request, response),
  );
  // The temporary password is shown once; never cache this response.
  response.set("Cache-Control", "no-store");
  sendResponse(response, { statusCode: 201, message: "User created successfully", data: result });
});

const update = withActor(async (request, response, actorId) => {
  const { params, body } = getValidatedRequest<typeof updateUserSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "User updated successfully",
    data: await userService.updateUser(
      actorId,
      params.userId,
      body,
      createAuditRequestContext(request, response),
    ),
  });
});

const status = (value: Exclude<UserStatus, "INVITED">) =>
  withActor(async (request, response, actorId) => {
    const { params } = getValidatedRequest<typeof userParamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "User status updated",
      data: await userService.setStatus(
        actorId,
        params.userId,
        value,
        createAuditRequestContext(request, response),
      ),
    });
  });

const resetPassword = withActor(async (request, response, actorId) => {
  const { params } = getValidatedRequest<typeof userParamsSchema>(response);
  const result = await userService.resetPassword(
    actorId,
    params.userId,
    createAuditRequestContext(request, response),
  );
  response.set("Cache-Control", "no-store");
  sendResponse(response, { statusCode: 200, message: "Temporary password created", data: result });
});

const setBranches = withActor(async (request, response, actorId) => {
  const { params, body } = getValidatedRequest<typeof setBranchesSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Branches updated",
    data: await userService.setBranches(
      actorId,
      params.userId,
      body.branchIds,
      body.defaultBranchId,
      createAuditRequestContext(request, response),
    ),
  });
});

const grantRole = withActor(async (request, response, actorId) => {
  const { params, body } = getValidatedRequest<typeof grantRoleSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Role granted",
    data: await userService.grantRole(
      actorId,
      params.userId,
      body.roleId,
      body.branchId,
      createAuditRequestContext(request, response),
    ),
  });
});

const revokeRole = withActor(async (request, response, actorId) => {
  const { params } = getValidatedRequest<typeof grantParamsSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Role removed",
    data: await userService.revokeRole(
      actorId,
      params.userId,
      params.grantId,
      createAuditRequestContext(request, response),
    ),
  });
});

const linkEmployee = withActor(async (request, response, actorId) => {
  const { params, body } = getValidatedRequest<typeof linkEmployeeSchema>(response);
  sendResponse(response, {
    statusCode: 200,
    message: "Employee link updated",
    data: await userService.linkEmployee(
      actorId,
      params.userId,
      body.employeeId,
      createAuditRequestContext(request, response),
    ),
  });
});

export {
  create,
  detail,
  grantRole,
  linkableEmployees,
  linkEmployee,
  list,
  resetPassword,
  revokeRole,
  roles,
  setBranches,
  status,
  update,
};
