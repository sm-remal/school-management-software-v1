"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { formatPercentage } from "../types/attendance-report.types";
import { getStudentAttendanceReport } from "./attendance-api";

const monthName = (month: string): string =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

type StudentAttendancePanelProps = Readonly<{
  branchId: string;
  studentId: string;
  accessToken: string;
  onClose: () => void;
}>;

// One student's attendance for an academic year, month by month.
const StudentAttendancePanel = ({ branchId, studentId, accessToken, onClose }: StudentAttendancePanelProps) => {
  const [yearId, setYearId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: queryKeys.attendance.student(branchId, studentId, yearId),
    queryFn: () => getStudentAttendanceReport(branchId, studentId, yearId, accessToken),
  });

  return (
    <section className="space-y-3 border border-border bg-card p-4" aria-label="Student attendance">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">{query.data?.data.student.fullName ?? "Student attendance"}</h3>
          {query.data?.data ? (
            <p className="text-xs text-muted-foreground">
              {query.data.data.student.studentNumber}
              {query.data.data.placement
                ? ` · ${query.data.data.placement.className}${query.data.data.placement.sectionName ? `, Section ${query.data.data.placement.sectionName}` : ""}${query.data.data.placement.rollNumber ? ` · Roll ${query.data.data.placement.rollNumber}` : ""}`
                : ""}
              {query.data.data.from ? ` · ${query.data.data.from} to ${query.data.data.to}` : ""}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {query.data && query.data.data.years.length > 1 ? (
            <select
              aria-label="Academic year"
              className="h-8 border border-input bg-background px-2 text-sm"
              onChange={(event) => setYearId(event.target.value)}
              value={yearId ?? query.data.data.academicYear?.id ?? ""}
            >
              {query.data.data.years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                </option>
              ))}
            </select>
          ) : null}
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      </div>
      {query.isPending ? <LoadingState label="Loading student attendance" /> : null}
      {query.isError ? (
        <ErrorState
          description={query.error instanceof ApiError ? query.error.message : "Please try again."}
          title="Could not load"
        />
      ) : null}
      {query.data && query.data.data.months.length === 0 ? (
        <p className="text-sm text-muted-foreground">No school days yet in this academic year.</p>
      ) : null}
      {query.data && query.data.data.months.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Month</th>
                <th className="px-2 py-2 text-right">School days</th>
                <th className="px-2 py-2 text-right">Present</th>
                <th className="px-2 py-2 text-right">Late</th>
                <th className="px-2 py-2 text-right">Absent</th>
                <th className="px-2 py-2 text-right">Leave</th>
                <th className="px-2 py-2 text-right">Not marked</th>
                <th className="px-2 py-2 text-right">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {query.data.data.months.map((month) => (
                <tr key={month.month}>
                  <td className="px-2 py-1.5">{monthName(month.month)}</td>
                  <td className="px-2 py-1.5 text-right">{month.schoolDays}</td>
                  <td className="px-2 py-1.5 text-right">{month.present}</td>
                  <td className="px-2 py-1.5 text-right">{month.late}</td>
                  <td className="px-2 py-1.5 text-right">{month.absent}</td>
                  <td className="px-2 py-1.5 text-right">{month.leave}</td>
                  <td className="px-2 py-1.5 text-right">{month.unmarked}</td>
                  <td className="px-2 py-1.5 text-right font-medium">{formatPercentage(month.percentage)}</td>
                </tr>
              ))}
            </tbody>
            {query.data.data.totals ? (
              <tfoot className="border-t-2 border-border font-semibold">
                <tr>
                  <td className="px-2 py-2">Year to date</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.schoolDays}</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.present}</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.late}</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.absent}</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.leave}</td>
                  <td className="px-2 py-2 text-right">{query.data.data.totals.unmarked}</td>
                  <td className="px-2 py-2 text-right">{formatPercentage(query.data.data.totals.percentage)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      ) : null}
    </section>
  );
};

export { StudentAttendancePanel };
