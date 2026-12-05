import type { RequestHandler } from "express";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import { examService } from "./exam.service";
import type {
  addAllExamSubjectsSchema,
  addExamSubjectSchema,
  createExamSchema,
  createExamTypeSchema,
  createGradingScaleSchema,
  createSemesterSchema,
  examParamsSchema,
  examStatusSchema,
  examSubjectParamsSchema,
  gradingScaleParamsSchema,
  listExamSubjectsSchema,
  listExamsSchema,
  listExamTypesSchema,
  listSemestersSchema,
  semesterParamsSchema,
  standardSemestersSchema,
  updateExamSchema,
  updateExamSubjectSchema,
  updateExamTypeSchema,
  updateGradingScaleSchema,
  updateSemesterSchema,
} from "./exam.validation";
import { examSubjectService } from "./exam-subject.service";
import { examTypeService } from "./exam-type.service";
import { gradingScaleService } from "./grading-scale.service";
import { semesterService } from "./semester.service";

// ---------------------------------------------------------------- semesters

const listSemesters: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listSemestersSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Semesters retrieved successfully",
      data: await semesterService.listSemesters(params.branchId, query.academicYearId),
    });
  } catch (error) {
    next(error);
  }
};

const createSemester: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createSemesterSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Semester created successfully",
      data: await semesterService.createSemester(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const createStandardSemesters: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof standardSemestersSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Standard semesters added successfully",
      data: await semesterService.createStandardSemesters(
        params.branchId,
        body.academicYearId,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateSemester: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateSemesterSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Semester updated successfully",
      data: await semesterService.updateSemester(
        params.semesterId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteSemester: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof semesterParamsSchema>(response);
    await semesterService.deleteSemester(
      params.semesterId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Semester deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

// --------------------------------------------------------------- exam types

const listExamTypes: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof listExamTypesSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam types retrieved successfully",
      data: await examTypeService.listExamTypes(params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const createExamType: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createExamTypeSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Exam type created successfully",
      data: await examTypeService.createExamType(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateExamType: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateExamTypeSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam type updated successfully",
      data: await examTypeService.updateExamType(
        params.examTypeId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

// -------------------------------------------------------------------- exams

const listExams: RequestHandler = async (_request, response, next) => {
  try {
    const { params, query } = getValidatedRequest<typeof listExamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exams retrieved successfully",
      data: await examService.listExams(params.branchId, query),
    });
  } catch (error) {
    next(error);
  }
};

const getExam: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examParamsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam retrieved successfully",
      data: await examService.getExam(params.examId, params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const createExams: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof createExamSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Exams created successfully",
      data: await examService.createExams(
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateExam: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateExamSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam updated successfully",
      data: await examService.updateExam(
        params.examId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const changeExamStatus: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof examStatusSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam status updated successfully",
      data: await examService.changeStatus(
        params.examId,
        params.branchId,
        body.status,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteExam: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examParamsSchema>(response);
    await examService.deleteExam(
      params.examId,
      params.branchId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, { statusCode: 200, message: "Exam deleted successfully", data: null });
  } catch (error) {
    next(error);
  }
};

// ------------------------------------------------------------ exam subjects

const listExamSubjects: RequestHandler = async (_request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof listExamSubjectsSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam subjects retrieved successfully",
      data: await examSubjectService.listSubjects(params.examId, params.branchId),
    });
  } catch (error) {
    next(error);
  }
};

const addExamSubject: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof addExamSubjectSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Exam subject added successfully",
      data: await examSubjectService.addSubject(
        params.examId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const addAllExamSubjects: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof addAllExamSubjectsSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Class subjects added to the exam successfully",
      data: await examSubjectService.addAllSubjects(
        params.examId,
        params.branchId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateExamSubject: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateExamSubjectSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Exam subject updated successfully",
      data: await examSubjectService.updateSubject(
        params.examId,
        params.branchId,
        params.examSubjectId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const removeExamSubject: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof examSubjectParamsSchema>(response);
    await examSubjectService.removeSubject(
      params.examId,
      params.branchId,
      params.examSubjectId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Exam subject removed successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

// ----------------------------------------------------------- grading scales

const listGradingScales: RequestHandler = async (_request, response, next) => {
  try {
    sendResponse(response, {
      statusCode: 200,
      message: "Grading scales retrieved successfully",
      data: await gradingScaleService.listGradingScales(),
    });
  } catch (error) {
    next(error);
  }
};

const createGradingScale: RequestHandler = async (request, response, next) => {
  try {
    const { body } = getValidatedRequest<typeof createGradingScaleSchema>(response);
    sendResponse(response, {
      statusCode: 201,
      message: "Grading scale version created successfully",
      data: await gradingScaleService.createGradingScale(
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const updateGradingScale: RequestHandler = async (request, response, next) => {
  try {
    const { params, body } = getValidatedRequest<typeof updateGradingScaleSchema>(response);
    sendResponse(response, {
      statusCode: 200,
      message: "Grading scale updated successfully",
      data: await gradingScaleService.updateGradingScale(
        params.scaleId,
        body,
        createAuditRequestContext(request, response),
      ),
    });
  } catch (error) {
    next(error);
  }
};

const deleteGradingScale: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof gradingScaleParamsSchema>(response);
    await gradingScaleService.deleteGradingScale(
      params.scaleId,
      createAuditRequestContext(request, response),
    );
    sendResponse(response, {
      statusCode: 200,
      message: "Grading scale version deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export {
  addAllExamSubjects,
  addExamSubject,
  changeExamStatus,
  createExams,
  createExamType,
  createGradingScale,
  createSemester,
  createStandardSemesters,
  deleteExam,
  deleteGradingScale,
  deleteSemester,
  getExam,
  listExamSubjects,
  listExams,
  listExamTypes,
  listGradingScales,
  listSemesters,
  removeExamSubject,
  updateExam,
  updateExamSubject,
  updateExamType,
  updateGradingScale,
  updateSemester,
};
