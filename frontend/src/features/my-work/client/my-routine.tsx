"use client";

import { useQuery } from "@tanstack/react-query";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { dayLabel, routineGrid, weekday } from "../types/my-work.types";
import { getMyRoutine } from "./my-work-api";

// "My routine": the signed-in teacher's weekly classes and this week's
// substitute duties (client decision 27). See docs/MY_WORK.md.

const MyRoutine = () => {
  const { accessToken } = useAuth();
  const routineQuery = useQuery({
    enabled: accessToken !== null,
    queryKey: queryKeys.me.routine(),
    queryFn: () => getMyRoutine(accessToken ?? ""),
  });

  if (!accessToken) {
    return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
  }
  if (routineQuery.isPending) return <LoadingState label="Loading your routine" />;
  if (routineQuery.isError) {
    return (
      <ErrorState
        description={routineQuery.error instanceof ApiError ? routineQuery.error.message : "Please try again."}
        title="Your routine could not be loaded"
      />
    );
  }

  const routine = routineQuery.data.data;
  const { periods, days } = routineGrid(routine.entries);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          description={
            routine.academicYear
              ? `Your weekly classes in ${routine.academicYear.name}, and substitute classes from ${weekday(routine.from)} to ${weekday(routine.to)}.`
              : "There is no current academic year in your branch yet."
          }
          title="My routine"
        />
        <Button className="print:hidden" onClick={() => window.print()} type="button" variant="outline">
          Print
        </Button>
      </div>

      {routine.entries.length === 0 ? (
        <EmptyState description="You have no classes in the routine." title="No classes" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Day</th>
                {periods.map((period) => (
                  <th className="px-3 py-2" key={period.periodNo}>
                    {period.periodName}
                    <span className="block font-normal">
                      {period.startTime}–{period.endTime}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {days.map((row) => (
                <tr key={row.day}>
                  <th className="px-3 py-2 font-medium">{dayLabel(row.day)}</th>
                  {row.cells.map((cell, index) => (
                    <td className="px-3 py-2 align-top" key={periods[index]?.periodNo ?? index}>
                      {cell ? (
                        <>
                          <span className="font-medium">{cell.subjectName}</span>
                          <span className="block text-xs text-muted-foreground">
                            {cell.className} · {cell.sectionName}
                            {cell.room ? ` · Room ${cell.room}` : ""}
                          </span>
                        </>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="font-heading text-lg font-semibold">Substitute classes this week</h2>
        {routine.substitutes.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {routine.substitutes.map((entry) => (
              <li key={`${entry.date}-${entry.periodNo}-${entry.role}`}>
                <span className="font-medium">
                  {weekday(entry.date)}, {entry.periodName} ({entry.startTime}–{entry.endTime}):
                </span>{" "}
                {entry.role === "COVERING"
                  ? `You take ${entry.subjectName}, ${entry.className} · ${entry.sectionName}${entry.room ? `, room ${entry.room}` : ""}${entry.otherTeacherName ? `, for ${entry.otherTeacherName}` : ""}.`
                  : `${entry.otherTeacherName ?? "A substitute"} takes your ${entry.subjectName} class, ${entry.className} · ${entry.sectionName}.`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

export { MyRoutine };
