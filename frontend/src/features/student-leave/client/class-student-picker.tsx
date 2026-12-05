"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import type { LeaveStudent, PickerSection } from "../types/student-leave.types";
import { listPickerSections, listSectionStudents } from "./student-leave-api";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

type Option = Readonly<{ id: string; label: string }>;

// Distinct academic years, current first.
const yearsOf = (sections: readonly PickerSection[]): Option[] => {
  const seen = new Map<string, PickerSection>();
  for (const section of sections) if (!seen.has(section.academicYearId)) seen.set(section.academicYearId, section);
  return [...seen.values()]
    .sort((left, right) => Number(right.isCurrentYear) - Number(left.isCurrentYear))
    .map((section) => ({
      id: section.academicYearId,
      label: `${section.academicYearName}${section.isCurrentYear ? " (Current)" : ""}`,
    }));
};

// Distinct classes in the year, keeping the server's class order.
const classesOf = (sections: readonly PickerSection[], yearId: string): Option[] => {
  const seen = new Map<string, Option>();
  for (const section of sections) {
    if (section.academicYearId === yearId && !seen.has(section.classId)) {
      seen.set(section.classId, { id: section.classId, label: section.className });
    }
  }
  return [...seen.values()];
};

const sectionsOf = (sections: readonly PickerSection[], yearId: string, classId: string): Option[] =>
  sections
    .filter((section) => section.academicYearId === yearId && section.classId === classId)
    .map((section) => ({ id: section.id, label: section.name }));

const studentLabel = (student: LeaveStudent): string =>
  `${student.rollNumber ? `Roll ${student.rollNumber} — ` : ""}${student.fullName} (${student.studentNumber})`;

const Select = ({
  id,
  label,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: Readonly<{
  id: string;
  label: string;
  value: string;
  options: readonly Option[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}>): ReactNode => (
  <label className="block space-y-1 text-sm" htmlFor={id}>
    <span>{label}</span>
    <select
      className={selectClassName}
      disabled={disabled}
      id={id}
      onChange={(event) => onChange(event.target.value)}
      value={value}
    >
      <option value="">{placeholder}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

type ClassStudentPickerProps = Readonly<{
  branchId: string;
  accessToken: string;
  onPick: (student: LeaveStudent) => void;
}>;

const ClassStudentPicker = ({ branchId, accessToken, onPick }: ClassStudentPickerProps) => {
  const [pickedYearId, setPickedYearId] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");

  const sectionsQuery = useQuery({
    queryKey: queryKeys.studentLeave.sections(branchId),
    queryFn: () => listPickerSections(branchId, accessToken),
  });
  const sections = sectionsQuery.data?.data ?? [];
  const years = yearsOf(sections);
  const yearId = pickedYearId ?? years[0]?.id ?? "";
  const classes = classesOf(sections, yearId);
  const sectionOptions = sectionsOf(sections, yearId, classId);

  const studentsQuery = useQuery({
    enabled: sectionId !== "",
    queryKey: queryKeys.studentLeave.sectionStudents(branchId, sectionId),
    queryFn: () => listSectionStudents(branchId, sectionId, accessToken),
  });
  const students = studentsQuery.data?.data ?? [];

  if (sectionsQuery.isPending) return <p className="text-sm text-muted-foreground">Loading classes…</p>;
  if (sectionsQuery.isError) {
    return (
      <p className="text-sm text-destructive">
        {sectionsQuery.error instanceof ApiError ? sectionsQuery.error.message : "Classes could not be loaded."}
      </p>
    );
  }
  if (sections.length === 0) {
    return <p className="text-sm text-muted-foreground">No active class or section in this branch.</p>;
  }

  const studentPlaceholder = (): string => {
    if (sectionId === "") return "Choose a section first";
    if (studentsQuery.isPending) return "Loading students…";
    if (students.length === 0) return "No students in this section";
    return "Choose a student";
  };

  return (
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
      {years.length > 1 ? (
        <Select
          id="student-leave-pick-year"
          label="Academic year"
          onChange={(value) => {
            setPickedYearId(value);
            setClassId("");
            setSectionId("");
          }}
          options={years}
          placeholder="Choose a year"
          value={yearId}
        />
      ) : null}
      <Select
        id="student-leave-pick-class"
        label="Class"
        onChange={(value) => {
          setClassId(value);
          setSectionId("");
        }}
        options={classes}
        placeholder="Choose a class"
        value={classId}
      />
      <Select
        disabled={classId === ""}
        id="student-leave-pick-section"
        label="Section"
        onChange={setSectionId}
        options={sectionOptions}
        placeholder={classId === "" ? "Choose a class first" : "Choose a section"}
        value={sectionId}
      />
      <Select
        disabled={sectionId === "" || students.length === 0}
        id="student-leave-pick-student"
        label="Student (roll order)"
        onChange={(value) => {
          const student = students.find((row) => row.id === value);
          if (student) onPick(student);
        }}
        options={students.map((student) => ({ id: student.id, label: studentLabel(student) }))}
        placeholder={studentPlaceholder()}
        value=""
      />
    </div>
  );
};

export { ClassStudentPicker, classesOf, sectionsOf, studentLabel, yearsOf };
