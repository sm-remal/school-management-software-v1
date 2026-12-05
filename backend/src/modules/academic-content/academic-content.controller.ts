import type { Request, RequestHandler, Response } from "express";
import { getAuthenticatedUser } from "../../middlewares/authenticate";
import { sanitizeOriginalName } from "../../middlewares/uploader";
import { getValidatedRequest } from "../../middlewares/validate-request";
import { sendAttachment } from "../../shared/storage/send-attachment";
import { createAuditRequestContext } from "../../utility/auditLog";
import { sendResponse } from "../../utility/sendResponse";
import type {
  createSchema,
  listSchema,
  noteCreateSchema,
  noteListSchema,
  noteSchema,
  noteUpdateSchema,
  optionsSchema,
  syllabusSchema,
  updateSchema,
} from "./academic-content.validation";
import { classNoteService } from "./class-note.service";
import { syllabusService } from "./syllabus.service";

const handle =
  (
    statusCode: number,
    message: string,
    run: (request: Request, response: Response) => Promise<unknown>,
  ): RequestHandler =>
  async (request, response, next) => {
    try {
      sendResponse(response, { statusCode, message, data: await run(request, response) });
    } catch (error) {
      next(error);
    }
  };

const actor = (response: Response) => getAuthenticatedUser(response).id;

// Years, classes, subjects and the caller's teaching assignments for the forms.
const getOptions = handle(200, "Options retrieved successfully", (_request, response) => {
  const { params } = getValidatedRequest<typeof optionsSchema>(response);
  return syllabusService.getOptions(actor(response), params.branchId);
});

// ----------------------------------------------------------------- syllabi

const listSyllabi = handle(200, "Syllabi retrieved successfully", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof listSchema>(response);
  return syllabusService.list(actor(response), params.branchId, query);
});

const createSyllabus = handle(201, "Syllabus created", (request, response) => {
  const { params, body } = getValidatedRequest<typeof createSchema>(response);
  return syllabusService.create(
    actor(response),
    params.branchId,
    { ...body, description: body.description ?? null },
    createAuditRequestContext(request, response),
  );
});

const updateSyllabus = handle(200, "Syllabus updated", (request, response) => {
  const { params, body } = getValidatedRequest<typeof updateSchema>(response);
  return syllabusService.update(
    actor(response),
    params.branchId,
    params.syllabusId,
    body,
    createAuditRequestContext(request, response),
  );
});

const deleteSyllabus = handle(200, "Syllabus deleted", async (request, response) => {
  const { params } = getValidatedRequest<typeof syllabusSchema>(response);
  await syllabusService.remove(
    actor(response),
    params.branchId,
    params.syllabusId,
    createAuditRequestContext(request, response),
  );
  return null;
});

const downloadSyllabusFile: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof syllabusSchema>(response);
    sendAttachment(
      request,
      response,
      next,
      await syllabusService.openFile(params.branchId, params.syllabusId),
    );
  } catch (error) {
    next(error);
  }
};

const uploadSyllabusFile = handle(200, "File attached", (request, response) => {
  const { params } = getValidatedRequest<typeof syllabusSchema>(response);
  // singleDocumentUpload guarantees request.file is present.
  const file = request.file as Express.Multer.File;
  return syllabusService.setFile(
    actor(response),
    params.branchId,
    params.syllabusId,
    { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
    createAuditRequestContext(request, response),
  );
});

const removeSyllabusFile = handle(200, "File removed", async (request, response) => {
  const { params } = getValidatedRequest<typeof syllabusSchema>(response);
  await syllabusService.removeFile(
    actor(response),
    params.branchId,
    params.syllabusId,
    createAuditRequestContext(request, response),
  );
  return null;
});

// ------------------------------------------------------------- class notes

const listClassNotes = handle(200, "Class notes retrieved successfully", (_request, response) => {
  const { params, query } = getValidatedRequest<typeof noteListSchema>(response);
  return classNoteService.list(actor(response), params.branchId, query);
});

const createClassNote = handle(201, "Class note created", (request, response) => {
  const { params, body } = getValidatedRequest<typeof noteCreateSchema>(response);
  return classNoteService.create(
    actor(response),
    params.branchId,
    {
      ...body,
      content: body.content ?? null,
      linkUrl: body.linkUrl ?? null,
      availableFrom: body.availableFrom ?? null,
      availableTo: body.availableTo ?? null,
    },
    createAuditRequestContext(request, response),
  );
});

const updateClassNote = handle(200, "Class note updated", (request, response) => {
  const { params, body } = getValidatedRequest<typeof noteUpdateSchema>(response);
  return classNoteService.update(
    actor(response),
    params.branchId,
    params.noteId,
    body,
    createAuditRequestContext(request, response),
  );
});

const deleteClassNote = handle(200, "Class note deleted", async (request, response) => {
  const { params } = getValidatedRequest<typeof noteSchema>(response);
  await classNoteService.remove(
    actor(response),
    params.branchId,
    params.noteId,
    createAuditRequestContext(request, response),
  );
  return null;
});

const downloadClassNoteFile: RequestHandler = async (request, response, next) => {
  try {
    const { params } = getValidatedRequest<typeof noteSchema>(response);
    sendAttachment(
      request,
      response,
      next,
      await classNoteService.openFile(params.branchId, params.noteId),
    );
  } catch (error) {
    next(error);
  }
};

const uploadClassNoteFile = handle(200, "File attached", (request, response) => {
  const { params } = getValidatedRequest<typeof noteSchema>(response);
  const file = request.file as Express.Multer.File;
  return classNoteService.setFile(
    actor(response),
    params.branchId,
    params.noteId,
    { buffer: file.buffer, originalName: sanitizeOriginalName(file.originalname) },
    createAuditRequestContext(request, response),
  );
});

const removeClassNoteFile = handle(200, "File removed", async (request, response) => {
  const { params } = getValidatedRequest<typeof noteSchema>(response);
  await classNoteService.removeFile(
    actor(response),
    params.branchId,
    params.noteId,
    createAuditRequestContext(request, response),
  );
  return null;
});

export {
  createClassNote,
  createSyllabus,
  deleteClassNote,
  deleteSyllabus,
  downloadClassNoteFile,
  downloadSyllabusFile,
  getOptions,
  listClassNotes,
  listSyllabi,
  removeClassNoteFile,
  removeSyllabusFile,
  updateClassNote,
  updateSyllabus,
  uploadClassNoteFile,
  uploadSyllabusFile,
};
