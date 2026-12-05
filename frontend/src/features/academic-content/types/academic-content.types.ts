type Assignment = Readonly<{ academicYearId: string; classId: string; subjectId: string; sectionId?: string }>;

type ContentOptions = Readonly<{
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  classes: readonly Readonly<{ id: string; name: string }>[];
  subjects: readonly Readonly<{ id: string; name: string; code: string }>[];
  classSubjects: readonly Assignment[];
  sections: readonly Readonly<{ id: string; name: string; classId: string; academicYearId: string }>[];
  canManage: boolean;
  myAssignments: readonly Assignment[];
}>;

type AttachedFile = Readonly<{ fileName: string; mimeType: string; sizeBytes: number }>;

type Syllabus = Readonly<{
  id: string;
  academicYear: Readonly<{ id: string; name: string }>;
  class: Readonly<{ id: string; name: string | null }> | null;
  subject: Readonly<{ id: string; name: string; code: string }>;
  title: string;
  description: string | null;
  isPublished: boolean;
  file: AttachedFile | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
}>;

type SyllabusInput = Readonly<{
  academicYearId: string;
  classId: string;
  subjectId: string;
  title: string;
  description: string | null;
  isPublished: boolean;
}>;

type ClassNote = Readonly<{
  id: string;
  academicYear: Readonly<{ id: string; name: string | null }> | null;
  class: Readonly<{ id: string; name: string | null }> | null;
  section: Readonly<{ id: string; name: string | null }> | null;
  subject: Readonly<{ id: string; name: string | null; code: string | null }> | null;
  title: string;
  content: string | null;
  linkUrl: string | null;
  availableFrom: string | null;
  availableTo: string | null;
  isPublished: boolean;
  file: AttachedFile | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
}>;

type ClassNoteInput = Readonly<{
  sectionId: string;
  subjectId: string;
  title: string;
  content: string | null;
  linkUrl: string | null;
  availableFrom: string | null;
  availableTo: string | null;
  isPublished: boolean;
}>;

type ClassNoteChanges = Readonly<{
  title?: string;
  content?: string | null;
  linkUrl?: string | null;
  availableFrom?: string | null;
  availableTo?: string | null;
  isPublished?: boolean;
}>;

type SyllabusChanges = Readonly<{ title?: string; description?: string | null; isPublished?: boolean }>;

// Accepted attachment types (checked again by content on the server).
const attachmentAccept = ".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png,.webp";
const attachmentMaxBytes = 10_000_000;

const formatSize = (bytes: number): string =>
  bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1_000))} KB`;

const sameAssignment = (left: Assignment, right: Assignment) =>
  left.academicYearId === right.academicYearId && left.classId === right.classId && left.subjectId === right.subjectId;

// Classes the user may add a syllabus for in the year: all for managers,
// otherwise the classes they teach.
const allowedClasses = (options: ContentOptions, yearId: string) =>
  options.canManage
    ? options.classes
    : options.classes.filter((item) =>
        options.myAssignments.some((assignment) => assignment.academicYearId === yearId && assignment.classId === item.id),
      );

// Subjects for the class: the class's configured subjects for the year (all
// active subjects if none are configured), limited to taught subjects for
// non-managers.
const allowedSubjects = (options: ContentOptions, yearId: string, classId: string) => {
  const configured = options.classSubjects.filter(
    (row) => row.academicYearId === yearId && row.classId === classId,
  );
  const base =
    configured.length > 0
      ? options.subjects.filter((subject) => configured.some((row) => row.subjectId === subject.id))
      : options.subjects;
  return options.canManage
    ? base
    : base.filter((subject) =>
        options.myAssignments.some((assignment) =>
          sameAssignment(assignment, { academicYearId: yearId, classId, subjectId: subject.id }),
        ),
      );
};

// Sections of the class in the year: all for managers, otherwise the
// sections the user teaches.
const allowedSections = (options: ContentOptions, yearId: string, classId: string) =>
  options.sections.filter(
    (section) =>
      section.academicYearId === yearId &&
      section.classId === classId &&
      (options.canManage || options.myAssignments.some((assignment) => assignment.sectionId === section.id)),
  );

// Subjects for a class note: managers get the class's subjects; teachers get
// only what they teach in that exact section.
const allowedNoteSubjects = (options: ContentOptions, yearId: string, classId: string, sectionId: string) =>
  options.canManage
    ? allowedSubjects(options, yearId, classId)
    : options.subjects.filter((subject) =>
        options.myAssignments.some(
          (assignment) => assignment.sectionId === sectionId && assignment.subjectId === subject.id,
        ),
      );

// Classes that have at least one section the user may post notes to.
const allowedNoteClasses = (options: ContentOptions, yearId: string) =>
  options.classes.filter((item) => allowedSections(options, yearId, item.id).length > 0);

// Matches the server rule: only http(s) links.
const isWebLink = (value: string): boolean => /^https?:\/\/[^\s]+$/i.test(value.trim());

// "Always", "From …", "Until …", or a range, for the list.
const describeAvailability = (from: string | null, to: string | null): string => {
  if (from && to) return `${from} → ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return "Always";
};

export {
  allowedClasses,
  allowedNoteClasses,
  allowedNoteSubjects,
  allowedSections,
  allowedSubjects,
  attachmentAccept,
  attachmentMaxBytes,
  describeAvailability,
  formatSize,
  isWebLink,
};
export type {
  Assignment,
  AttachedFile,
  ClassNote,
  ClassNoteChanges,
  ClassNoteInput,
  ContentOptions,
  Syllabus,
  SyllabusChanges,
  SyllabusInput,
};
