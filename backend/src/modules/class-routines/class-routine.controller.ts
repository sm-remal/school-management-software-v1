import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { classRoutineService } from "./class-routine.service";
import type {
  assignSubstituteSchema,
  availableTeachersSchema,
  classRoutineParamsSchema,
  createClassRoutineSchema,
  listClassRoutinesSchema,
  substituteDaySchema,
  substituteParamsSchema,
  updateClassRoutineSchema,
} from "./class-routine.validation";
import { substituteService } from "./class-routine-substitute.service";

// Days shown in the routine grid (the weekly holiday is left out).
const workingDays: RequestHandler = (_request, response) => {
  sendResponse(response, {
    statusCode: 200,
    message: "Working days retrieved successfully",
    data: classRoutineService.workingDays(),
  });
};

const list: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listClassRoutinesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Class routine retrieved successfully",
      data: await classRoutineService.listRoutines(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const create: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createClassRoutineSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Routine entry created successfully",
      data: await classRoutineService.createRoutine(
        { ...body, branchId: params.branchId },
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const update: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateClassRoutineSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Routine entry updated successfully",
      data: await classRoutineService.updateRoutine(
        params.routineId,
        params.branchId,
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
    const { params } = getValidatedRequest<typeof classRoutineParamsSchema>(response);
    await classRoutineService.deleteRoutine(
      params.routineId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Routine entry removed successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

// ------------------------------------------------- substitutes (task 6.3)

const substituteDay: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof substituteDaySchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Substitute day retrieved successfully",
      data: await substituteService.getDay(params.branchId, query.date),
    });
  } catch (error) {
    next(error);
  }
};

const availableTeachers: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof availableTeachersSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Teachers retrieved successfully",
      data: await substituteService.availableTeachers(params.branchId, query.date, query.routineId),
    });
  } catch (error) {
    next(error);
  }
};

const assignSubstitute: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof assignSubstituteSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Substitute assigned",
      data: await substituteService.assign(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removeSubstitute: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof substituteParamsSchema>(response);
    await substituteService.remove(
      params.branchId,
      params.substituteId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Substitute removed", data: null });
  } catch (error) {
    next(error);
  }
};

export {
  assignSubstitute,
  availableTeachers,
  create,
  list,
  remove,
  removeSubstitute,
  substituteDay,
  update,
  workingDays,
};
