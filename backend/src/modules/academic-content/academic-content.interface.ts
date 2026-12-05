import type { StoredAttachment } from "../../shared/storage/entity-attachment.service";

// Academic content (6.7) types: syllabi and class notes.
// See docs/ACADEMIC_CONTENT.md.

// ------------------------------------------------------------------ syllabi

type SyllabusRecord = Readonly<{
  id: string;
  branchId: string;
  academicYearId: string;
  academicYearName: string;
  classId: string | null;
  className: string | null;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  title: string;
  description: string | null;
  isPublished: boolean;
  attachmentFileId: string | null;
  file: StoredAttachment | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}>;

type SyllabusFields = Readonly<{
  academicYearId: string;
  classId: string;
  subjectId: string;
  title: string;
  description: string | null;
  isPublished: boolean;
}>;

type SyllabusChanges = Readonly<{
  title?: string | undefined;
  description?: string | null | undefined;
  isPublished?: boolean | undefined;
}>;

type Assignment = Readonly<{
  academicYearId: string;
  classId: string;
  subjectId: string;
  // Present on teaching assignments; class notes are per section.
  sectionId?: string;
}>;

type SyllabusFilters = Readonly<{
  academicYearId?: string | undefined;
  classId?: string | undefined;
  subjectId?: string | undefined;
}>;

type ContentOptions = Readonly<{
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  classes: readonly Readonly<{ id: string; name: string }>[];
  subjects: readonly Readonly<{ id: string; name: string; code: string }>[];
  classSubjects: readonly Readonly<{
    academicYearId: string;
    classId: string;
    subjectId: string;
  }>[];
  sections: readonly Readonly<{
    id: string;
    name: string;
    classId: string;
    academicYearId: string;
  }>[];
}>;

type Reference = Readonly<{ branchId: string; status: string }>;

type SyllabusRepository = Readonly<{
  list(branchId: string, filters: SyllabusFilters): Promise<readonly SyllabusRecord[]>;
  find(id: string): Promise<SyllabusRecord | null>;
  findYear(id: string): Promise<Reference | null>;
  findClass(id: string): Promise<Reference | null>;
  findSubject(id: string): Promise<Reference | null>;
  // The user's teaching assignments in the branch (class taken from the section).
  assignmentsOf(userId: string, branchId: string): Promise<readonly Assignment[]>;
  options(branchId: string): Promise<ContentOptions>;
  create(data: SyllabusFields & { branchId: string; createdById: string }): Promise<SyllabusRecord>;
  update(id: string, changes: SyllabusChanges): Promise<SyllabusRecord>;
  // Deletes the syllabus and marks its file deleted in one transaction.
  remove(id: string, fileId: string | null): Promise<void>;
}>;

// -------------------------------------------------------------- class notes

type ClassNoteRecord = Readonly<{
  id: string;
  branchId: string;
  sectionId: string | null;
  sectionName: string | null;
  classId: string | null;
  className: string | null;
  academicYearId: string | null;
  academicYearName: string | null;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  title: string;
  content: string | null;
  linkUrl: string | null;
  availableFrom: Date | null;
  availableTo: Date | null;
  isPublished: boolean;
  attachmentFileId: string | null;
  file: StoredAttachment | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}>;

type NoteFields = Readonly<{
  sectionId: string;
  subjectId: string;
  title: string;
  content: string | null;
  linkUrl: string | null;
  availableFrom: Date | null;
  availableTo: Date | null;
  isPublished: boolean;
}>;

type NoteChanges = Readonly<{
  title?: string | undefined;
  content?: string | null | undefined;
  linkUrl?: string | null | undefined;
  availableFrom?: Date | null | undefined;
  availableTo?: Date | null | undefined;
  isPublished?: boolean | undefined;
}>;

type NoteFilters = Readonly<{
  academicYearId?: string | undefined;
  classId?: string | undefined;
  sectionId?: string | undefined;
  subjectId?: string | undefined;
}>;

type NoteSection = Readonly<{
  branchId: string;
  status: string;
  classId: string;
  academicYearId: string;
  classStatus: string;
  yearStatus: string;
}>;

type ClassNoteRepository = Readonly<{
  list(branchId: string, filters: NoteFilters): Promise<readonly ClassNoteRecord[]>;
  find(id: string): Promise<ClassNoteRecord | null>;
  findSection(id: string): Promise<NoteSection | null>;
  findSubject(id: string): Promise<Readonly<{ branchId: string; status: string }> | null>;
  assignmentsOf(userId: string, branchId: string): Promise<readonly Assignment[]>;
  create(
    data: NoteFields & { branchId: string; classId: string; createdById: string },
  ): Promise<ClassNoteRecord>;
  update(id: string, changes: NoteChanges): Promise<ClassNoteRecord>;
  remove(id: string, fileId: string | null): Promise<void>;
}>;

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

export type {
  Assignment,
  AuditContext,
  ClassNoteRecord,
  ClassNoteRepository,
  ContentOptions,
  NoteChanges,
  NoteFields,
  NoteFilters,
  NoteSection,
  Reference,
  SyllabusChanges,
  SyllabusFields,
  SyllabusFilters,
  SyllabusRecord,
  SyllabusRepository,
};
