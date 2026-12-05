"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { describeStudent, type LeaveStudent } from "../types/student-leave.types";
import { ClassStudentPicker } from "./class-student-picker";
import { createStudentLeave, previewStudentLeave, searchLeaveStudents } from "./student-leave-api";

type PickMode = "search" | "class";

type StudentLeaveFormProps = Readonly<{
  branchId: string;
  accessToken: string;
  requireCsrf: () => string;
  onCreated: () => void;
  onClose: () => void;
}>;

const StudentLeaveForm = ({ branchId, accessToken, requireCsrf, onCreated, onClose }: StudentLeaveFormProps) => {
  const [mode, setMode] = useState<PickMode>("search");
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState<LeaveStudent | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");
  const [requestedBy, setRequestedBy] = useState("");
  const [error, setError] = useState<string | null>(null);

  const term = search.trim();
  const searchQuery = useQuery({
    enabled: mode === "search" && student === null && term.length >= 2,
    queryKey: queryKeys.studentLeave.students(branchId, term),
    queryFn: () => searchLeaveStudents(branchId, term, accessToken),
  });

  const rangeReady = student !== null && fromDate !== "" && toDate !== "" && toDate >= fromDate;
  const previewQuery = useQuery({
    enabled: rangeReady,
    queryKey: queryKeys.studentLeave.preview(branchId, student?.id ?? "", fromDate, toDate),
    queryFn: () => previewStudentLeave(branchId, student?.id ?? "", fromDate, toDate, accessToken),
    retry: false,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createStudentLeave(
        branchId,
        {
          studentId: student?.id ?? "",
          fromDate,
          toDate,
          reason: reason.trim(),
          requestedBy: requestedBy.trim() || null,
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: () => {
      setError(null);
      onCreated();
    },
    onError: (mutationError) =>
      setError(mutationError instanceof ApiError ? mutationError.message : "The leave could not be saved."),
  });

  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        createMutation.mutate();
      }}
    >
      <h3 className="text-sm font-semibold">New student leave</h3>
      {error ? <ErrorState description={error} title="Leave not saved" /> : null}

      {student ? (
        <div className="flex flex-wrap items-center gap-3 border border-border bg-muted/40 p-2 text-sm">
          <span>
            <strong>{student.fullName}</strong> · {describeStudent(student)}
          </span>
          <Button onClick={() => setStudent(null)} size="sm" type="button" variant="outline">
            Change
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm" role="tablist">
            <span>Find the student:</span>
            {(["search", "class"] as const).map((option) => (
              <Button
                aria-selected={mode === option}
                key={option}
                onClick={() => setMode(option)}
                role="tab"
                size="sm"
                type="button"
                variant={mode === option ? "default" : "outline"}
              >
                {option === "search" ? "Search by name or number" : "Choose by class and section"}
              </Button>
            ))}
          </div>
          {mode === "class" ? (
            <ClassStudentPicker accessToken={accessToken} branchId={branchId} onPick={setStudent} />
          ) : (
            <>
              <label className="block space-y-1 text-sm" htmlFor="student-leave-search">
                <span>Student</span>
                <Input
                  autoComplete="off"
                  id="student-leave-search"
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Type a name or student number"
                  value={search}
                />
              </label>
              {term.length >= 2 && searchQuery.isSuccess ? (
                searchQuery.data.data.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No active student matches “{term}”.</p>
                ) : (
                  <ul className="divide-y divide-border border border-border">
                    {searchQuery.data.data.map((match) => (
                      <li key={match.id}>
                        <button
                          className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => setStudent(match)}
                          type="button"
                        >
                          <span className="font-medium">{match.fullName}</span>{" "}
                          <span className="text-muted-foreground">· {describeStudent(match)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="block space-y-1 text-sm" htmlFor="student-leave-from">
          <span>From</span>
          <Input
            className="h-10"
            id="student-leave-from"
            onChange={(event) => setFromDate(event.target.value)}
            type="date"
            value={fromDate}
          />
        </label>
        <label className="block space-y-1 text-sm" htmlFor="student-leave-to">
          <span>To</span>
          <Input
            className="h-10"
            id="student-leave-to"
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
            type="date"
            value={toDate}
          />
        </label>
        <label className="block space-y-1 text-sm lg:col-span-2" htmlFor="student-leave-by">
          <span>Requested by (optional)</span>
          <Input
            id="student-leave-by"
            maxLength={120}
            onChange={(event) => setRequestedBy(event.target.value)}
            placeholder="e.g. Father, by phone / Mother, written application"
            value={requestedBy}
          />
        </label>
      </div>
      <label className="block space-y-1 text-sm" htmlFor="student-leave-reason">
        <span>Reason</span>
        <Input
          id="student-leave-reason"
          maxLength={500}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Fever, family wedding"
          value={reason}
        />
      </label>

      <div className="text-sm" role="status">
        {rangeReady && previewQuery.isSuccess ? (
          <p>
            <strong>{previewQuery.data.data.days}</strong> school day(s) out of {previewQuery.data.data.calendarDays}{" "}
            (Fridays and holidays are not counted).
          </p>
        ) : null}
        {rangeReady && previewQuery.isError ? (
          <p className="text-destructive">
            {previewQuery.error instanceof ApiError ? previewQuery.error.message : "Days could not be counted."}
          </p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button disabled={!rangeReady || reason.trim().length < 2 || createMutation.isPending} type="submit">
          {createMutation.isPending ? "Saving…" : "Save leave"}
        </Button>
        <Button onClick={onClose} type="button" variant="outline">
          Close
        </Button>
      </div>
    </form>
  );
};

export { StudentLeaveForm };
