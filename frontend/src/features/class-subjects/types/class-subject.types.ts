type SubjectRole = "COMPULSORY" | "OPTIONAL" | "FOURTH";

type ClassSubject = Readonly<{
  id: string;
  classId: string;
  subjectId: string;
  academicYearId: string;
  role: SubjectRole;
  subject: Readonly<{
    id: string;
    name: string;
    code: string;
    isHifz: boolean;
  }>;
}>;

type CreateClassSubjectInput = Readonly<{
  academicYearId: string;
  classId: string;
  subjectId: string;
  role: SubjectRole;
}>;

type UpdateClassSubjectInput = Readonly<{
  role: SubjectRole;
}>;

export type {
  ClassSubject,
  CreateClassSubjectInput,
  SubjectRole,
  UpdateClassSubjectInput,
};
