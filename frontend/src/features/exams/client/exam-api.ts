import { apiClient } from "@/lib/client/api-client";
import type {
  CreateExamInput,
  Exam,
  ExamSubject,
  ExamSubjectInput,
  ExamSubjectList,
  ExamType,
  GradingScale,
  GradingScaleInput,
  ManualExamStatus,
  Semester,
  SemesterInput,
  UpdateExamInput,
} from "../types/exam.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string): string => `/exams/branches/${branchId}`;

// Semesters
const listSemesters = (branchId: string, academicYearId: string, token: string) =>
  apiClient.get<readonly Semester[]>(
    `${base(branchId)}/semesters?${new URLSearchParams({ academicYearId })}`,
    headers(token),
  );
const createSemester = (branchId: string, input: SemesterInput, token: string, csrf: string) =>
  apiClient.post<Semester, SemesterInput>(`${base(branchId)}/semesters`, input, headers(token, csrf));
const addStandardSemesters = (branchId: string, academicYearId: string, token: string, csrf: string) =>
  apiClient.post<readonly Semester[], { academicYearId: string }>(
    `${base(branchId)}/semesters/standard`,
    { academicYearId },
    headers(token, csrf),
  );
const updateSemester = (
  branchId: string,
  semesterId: string,
  input: Omit<SemesterInput, "academicYearId">,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Semester, Omit<SemesterInput, "academicYearId">>(
    `${base(branchId)}/semesters/${semesterId}`,
    input,
    headers(token, csrf),
  );
const deleteSemester = (branchId: string, semesterId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${base(branchId)}/semesters/${semesterId}`, headers(token, csrf));

// Exam types
const listExamTypes = (branchId: string, token: string) =>
  apiClient.get<readonly ExamType[]>(`${base(branchId)}/types`, headers(token));
const createExamType = (
  branchId: string,
  input: { name: string; code: string },
  token: string,
  csrf: string,
) =>
  apiClient.post<ExamType, { name: string; code: string }>(
    `${base(branchId)}/types`,
    input,
    headers(token, csrf),
  );
const updateExamType = (
  branchId: string,
  examTypeId: string,
  input: { name?: string; status?: "ACTIVE" | "INACTIVE" },
  token: string,
  csrf: string,
) =>
  apiClient.patch<ExamType, { name?: string; status?: "ACTIVE" | "INACTIVE" }>(
    `${base(branchId)}/types/${examTypeId}`,
    input,
    headers(token, csrf),
  );

// Exams
const listExams = (
  branchId: string,
  filters: Readonly<{ academicYearId: string; semesterId?: string; classId?: string }>,
  token: string,
) => {
  const query = new URLSearchParams(
    Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return apiClient.get<readonly Exam[]>(`${base(branchId)}?${query}`, headers(token));
};
const createExams = (branchId: string, input: CreateExamInput, token: string, csrf: string) =>
  apiClient.post<readonly Exam[], CreateExamInput>(base(branchId), input, headers(token, csrf));
const updateExam = (
  branchId: string,
  examId: string,
  input: UpdateExamInput,
  token: string,
  csrf: string,
) => apiClient.patch<Exam, UpdateExamInput>(`${base(branchId)}/${examId}`, input, headers(token, csrf));
const changeExamStatus = (
  branchId: string,
  examId: string,
  status: ManualExamStatus,
  token: string,
  csrf: string,
) =>
  apiClient.post<Exam, { status: ManualExamStatus }>(
    `${base(branchId)}/${examId}/status`,
    { status },
    headers(token, csrf),
  );
const deleteExam = (branchId: string, examId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${base(branchId)}/${examId}`, headers(token, csrf));

// Exam subjects and schedule (7.2)
const subjectsPath = (branchId: string, examId: string) => `${base(branchId)}/${examId}/subjects`;

const listExamSubjects = (branchId: string, examId: string, token: string) =>
  apiClient.get<ExamSubjectList>(subjectsPath(branchId, examId), headers(token));
const addExamSubject = (
  branchId: string,
  examId: string,
  input: ExamSubjectInput & { subjectId: string },
  token: string,
  csrf: string,
) =>
  apiClient.post<ExamSubject, ExamSubjectInput & { subjectId: string }>(
    subjectsPath(branchId, examId),
    input,
    headers(token, csrf),
  );
const addAllExamSubjects = (
  branchId: string,
  examId: string,
  input: Readonly<{ cqFullMarks: number; mcqFullMarks: number | null; passMarks: number }>,
  token: string,
  csrf: string,
) =>
  apiClient.post<ExamSubjectList, typeof input>(
    `${subjectsPath(branchId, examId)}/all`,
    input,
    headers(token, csrf),
  );
const updateExamSubject = (
  branchId: string,
  examId: string,
  examSubjectId: string,
  input: Partial<ExamSubjectInput>,
  token: string,
  csrf: string,
) =>
  apiClient.patch<ExamSubject, Partial<ExamSubjectInput>>(
    `${subjectsPath(branchId, examId)}/${examSubjectId}`,
    input,
    headers(token, csrf),
  );
const removeExamSubject = (
  branchId: string,
  examId: string,
  examSubjectId: string,
  token: string,
  csrf: string,
) => apiClient.delete<null>(`${subjectsPath(branchId, examId)}/${examSubjectId}`, headers(token, csrf));

// Grading scales are organization-wide, so they have no branch in the path.
const listGradingScales = (token: string) =>
  apiClient.get<readonly GradingScale[]>("/exams/grading-scales", headers(token));
const createGradingScale = (input: GradingScaleInput, token: string, csrf: string) =>
  apiClient.post<GradingScale, GradingScaleInput>("/exams/grading-scales", input, headers(token, csrf));
const updateGradingScale = (
  scaleId: string,
  input: Partial<Omit<GradingScaleInput, "effectiveFrom">>,
  token: string,
  csrf: string,
) =>
  apiClient.patch<GradingScale, Partial<Omit<GradingScaleInput, "effectiveFrom">>>(
    `/exams/grading-scales/${scaleId}`,
    input,
    headers(token, csrf),
  );
const deleteGradingScale = (scaleId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/exams/grading-scales/${scaleId}`, headers(token, csrf));

export { createGradingScale, deleteGradingScale, listGradingScales, updateGradingScale };

export {
  addAllExamSubjects,
  addExamSubject,
  listExamSubjects,
  removeExamSubject,
  updateExamSubject,
};

export {
  addStandardSemesters,
  changeExamStatus,
  createExams,
  createExamType,
  createSemester,
  deleteExam,
  deleteSemester,
  listExams,
  listExamTypes,
  listSemesters,
  updateExam,
  updateExamType,
  updateSemester,
};
