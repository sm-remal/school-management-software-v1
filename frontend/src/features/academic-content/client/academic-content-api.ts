import { apiClient } from "@/lib/client/api-client";
import type {
  AttachedFile,
  ClassNote,
  ClassNoteChanges,
  ClassNoteInput,
  ContentOptions,
  Syllabus,
  SyllabusChanges,
  SyllabusInput,
} from "../types/academic-content.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const branchPath = (branchId: string) => `/academic-content/branches/${branchId}`;
const syllabusPath = (branchId: string, syllabusId: string) => `${branchPath(branchId)}/syllabi/${syllabusId}`;

const getContentOptions = (branchId: string, token: string) =>
  apiClient.get<ContentOptions>(`${branchPath(branchId)}/options`, headers(token));

const listSyllabi = (
  branchId: string,
  filters: Readonly<{ academicYearId?: string; classId?: string; subjectId?: string }>,
  token: string,
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return apiClient.get<readonly Syllabus[]>(`${branchPath(branchId)}/syllabi?${query}`, headers(token));
};

const createSyllabus = (branchId: string, input: SyllabusInput, token: string, csrf: string) =>
  apiClient.post<Syllabus, SyllabusInput>(`${branchPath(branchId)}/syllabi`, input, headers(token, csrf));

const updateSyllabus = (branchId: string, syllabusId: string, changes: SyllabusChanges, token: string, csrf: string) =>
  apiClient.patch<Syllabus, SyllabusChanges>(syllabusPath(branchId, syllabusId), changes, headers(token, csrf));

const deleteSyllabus = (branchId: string, syllabusId: string, token: string, csrf: string) =>
  apiClient.delete<null>(syllabusPath(branchId, syllabusId), headers(token, csrf));

const uploadSyllabusFile = (branchId: string, syllabusId: string, file: File, token: string, csrf: string) => {
  const form = new FormData();
  form.append("file", file);
  return apiClient.upload<AttachedFile & { fileId: string }>(`${syllabusPath(branchId, syllabusId)}/file`, form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeSyllabusFile = (branchId: string, syllabusId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${syllabusPath(branchId, syllabusId)}/file`, headers(token, csrf));

const downloadSyllabusFile = (branchId: string, syllabusId: string, token: string) =>
  apiClient.getBlob(`${syllabusPath(branchId, syllabusId)}/file`, headers(token));

const notePath = (branchId: string, noteId: string) => `${branchPath(branchId)}/class-notes/${noteId}`;

const listClassNotes = (
  branchId: string,
  filters: Readonly<{ academicYearId?: string; classId?: string; sectionId?: string; subjectId?: string }>,
  token: string,
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return apiClient.get<readonly ClassNote[]>(`${branchPath(branchId)}/class-notes?${query}`, headers(token));
};

const createClassNote = (branchId: string, input: ClassNoteInput, token: string, csrf: string) =>
  apiClient.post<ClassNote, ClassNoteInput>(`${branchPath(branchId)}/class-notes`, input, headers(token, csrf));

const updateClassNote = (branchId: string, noteId: string, changes: ClassNoteChanges, token: string, csrf: string) =>
  apiClient.patch<ClassNote, ClassNoteChanges>(notePath(branchId, noteId), changes, headers(token, csrf));

const deleteClassNote = (branchId: string, noteId: string, token: string, csrf: string) =>
  apiClient.delete<null>(notePath(branchId, noteId), headers(token, csrf));

const uploadClassNoteFile = (branchId: string, noteId: string, file: File, token: string, csrf: string) => {
  const form = new FormData();
  form.append("file", file);
  return apiClient.upload<AttachedFile & { fileId: string }>(`${notePath(branchId, noteId)}/file`, form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeClassNoteFile = (branchId: string, noteId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${notePath(branchId, noteId)}/file`, headers(token, csrf));

const downloadClassNoteFile = (branchId: string, noteId: string, token: string) =>
  apiClient.getBlob(`${notePath(branchId, noteId)}/file`, headers(token));

// Saves a fetched Blob under the given name.
const saveBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

export {
  createClassNote,
  deleteClassNote,
  downloadClassNoteFile,
  listClassNotes,
  removeClassNoteFile,
  updateClassNote,
  uploadClassNoteFile,
  createSyllabus,
  deleteSyllabus,
  downloadSyllabusFile,
  getContentOptions,
  listSyllabi,
  removeSyllabusFile,
  saveBlob,
  updateSyllabus,
  uploadSyllabusFile,
};
