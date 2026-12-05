// Student subject choice: optional and 4th subjects per student.
// The backend checks every rule; these helpers shape the grid.

type ChoiceRole = "OPTIONAL" | "FOURTH";

type ChoosableSubject = Readonly<{
  classSubjectId: string;
  subjectId: string;
  name: string;
  code: string | null;
  role: ChoiceRole;
}>;

type Choice = Readonly<{ classSubjectId: string; role: ChoiceRole }>;

type ChoiceStudent = Readonly<{
  enrollmentId: string;
  studentId: string;
  name: string;
  studentNumber: string;
  rollNumber: string | null;
  choices: readonly Choice[];
  markedClassSubjectIds: readonly string[];
}>;

type SectionChoices = Readonly<{
  section: Readonly<{ id: string; name: string; className: string; academicYearId: string }>;
  subjects: readonly ChoosableSubject[];
  students: readonly ChoiceStudent[];
}>;

type ChoiceOptions = Readonly<{
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  sections: readonly Readonly<{
    id: string;
    name: string;
    academicYearId: string;
    class: Readonly<{ id: string; name: string; displayOrder: number }>;
  }>[];
}>;

// One grid cell: not taken, taken as a main subject, or taken as the 4th.
type CellValue = "" | ChoiceRole;

// enrollmentId -> classSubjectId -> value
type Grid = Record<string, Record<string, CellValue>>;

const gridFrom = (students: readonly ChoiceStudent[]): Grid =>
  Object.fromEntries(
    students.map((student) => [
      student.enrollmentId,
      Object.fromEntries(student.choices.map((choice) => [choice.classSubjectId, choice.role])),
    ]),
  );

const choicesOf = (row: Readonly<Record<string, CellValue>> | undefined): Choice[] =>
  Object.entries(row ?? {})
    .filter((entry): entry is [string, ChoiceRole] => entry[1] !== "")
    .map(([classSubjectId, role]) => ({ classSubjectId, role }))
    .sort((left, right) => left.classSubjectId.localeCompare(right.classSubjectId));

const choiceKey = (choices: readonly Choice[]): string =>
  choices
    .map((choice) => `${choice.classSubjectId}:${choice.role}`)
    .sort()
    .join("|");

const sameChoices = (left: readonly Choice[], right: readonly Choice[]): boolean =>
  choiceKey(left) === choiceKey(right);

// Students whose choices differ from what is saved.
const changedStudents = (students: readonly ChoiceStudent[], grid: Grid) =>
  students
    .map((student) => ({ enrollmentId: student.enrollmentId, choices: choicesOf(grid[student.enrollmentId]) }))
    .filter((entry) => {
      const student = students.find((item) => item.enrollmentId === entry.enrollmentId);
      return student !== undefined && !sameChoices(student.choices, entry.choices);
    });

// A problem in one student's row, or null.
const rowProblem = (row: Readonly<Record<string, CellValue>> | undefined): string | null =>
  choicesOf(row).filter((choice) => choice.role === "FOURTH").length > 1 ? "Only one 4th subject" : null;

export { changedStudents, choicesOf, gridFrom, rowProblem, sameChoices };
export type { CellValue, Choice, ChoiceOptions, ChoiceRole, ChoiceStudent, ChoosableSubject, Grid, SectionChoices };
