import type { LeaveStatus } from "@/features/leave/types/leave.types";

type LeaveStudent = Readonly<{
  id: string;
  studentNumber: string;
  fullName: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
}>;

type PickerSection = Readonly<{
  id: string;
  name: string;
  classId: string;
  className: string;
  academicYearId: string;
  academicYearName: string;
  isCurrentYear: boolean;
}>;

type StudentLeaveRequest = Readonly<{
  id: string;
  student: LeaveStudent | null;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  requestedBy: string | null;
  status: LeaveStatus;
  createdByName: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  createdAt: string;
}>;

type StudentLeaveInput = Readonly<{
  studentId: string;
  fromDate: string;
  toDate: string;
  reason: string;
  requestedBy: string | null;
}>;

const describeStudent = (student: LeaveStudent): string => {
  const placement = [student.className, student.sectionName ? `Section ${student.sectionName}` : null]
    .filter(Boolean)
    .join(", ");
  const roll = student.rollNumber ? `Roll ${student.rollNumber}` : null;
  return [student.studentNumber, placement || null, roll].filter(Boolean).join(" · ");
};

export { describeStudent };
export type { LeaveStudent, PickerSection, StudentLeaveInput, StudentLeaveRequest };
