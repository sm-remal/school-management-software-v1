"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { listStudents } from "@/features/students/client/student-api";
import { queryKeys } from "@/lib/client/query-keys";
import { type StudentCheck, statusLabels } from "../types/transfer.types";
import { checkStudent, issueLeavingTc, requestTransfer } from "./transfer-api";
import { type TransferPanelProps, transferMessage } from "./transfer-shared";

// Starting a TC: find an active student, see their class, unpaid fees and any
// open transfer, then either issue a leaving TC or request a transfer to
// another branch (which that branch approves after this one).

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

type Mode = "leaving" | "transfer";

const IssueTcPanel = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const today = dhakaToday();
  const [search, setSearch] = useState("");
  const [studentId, setStudentId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("leaving");
  const [form, setForm] = useState({ date: today, reason: "", conduct: "Good", waiver: "", toBranchId: "" });

  const searchQuery = useQuery({
    enabled: search.trim().length >= 2,
    queryKey: queryKeys.transfers.search(branchId, search.trim()),
    queryFn: () => listStudents(branchId, { page: 1, pageSize: 20, search: search.trim(), status: "ACTIVE" }, accessToken),
  });
  const checkQuery = useQuery({
    enabled: Boolean(studentId),
    queryKey: queryKeys.transfers.check(branchId, studentId ?? ""),
    queryFn: () => checkStudent(branchId, studentId ?? "", accessToken),
  });

  const leavingMutation = useMutation({
    mutationFn: () =>
      issueLeavingTc(
        branchId,
        {
          studentId: studentId ?? "",
          leavingDate: form.date,
          reason: form.reason.trim(),
          conduct: form.conduct.trim() || "Good",
          duesWaiverReason: form.waiver.trim() || null,
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setStudentId(null);
      await onChanged(`TC ${response.data.documentNo} issued; ${response.data.student.fullName} has left. Print it from the TCs tab.`);
    },
    onError: (error) => onError(transferMessage(error, "The TC could not be issued.")),
  });
  const requestMutation = useMutation({
    mutationFn: () =>
      requestTransfer(
        branchId,
        { studentId: studentId ?? "", toBranchId: form.toBranchId, effectiveDate: form.date, reason: form.reason.trim() },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setStudentId(null);
      await onChanged(
        `Transfer of ${response.data.student.fullName} to ${response.data.toBranch.name} requested. Approve it on the Outgoing tab to issue the TC.`,
      );
    },
    onError: (error) => onError(transferMessage(error, "The transfer could not be requested.")),
  });

  const renderStudent = (check: StudentCheck) => {
    const { student } = check;
    const busy = leavingMutation.isPending || requestMutation.isPending;
    const ready =
      form.reason.trim().length >= 3 &&
      /^\d{4}-\d{2}-\d{2}$/.test(form.date) &&
      (mode === "leaving" ? check.dues <= 0 || form.waiver.trim().length >= 3 : Boolean(form.toBranchId));
    return (
      <div className="space-y-4 border border-border bg-card p-4">
        <div>
          <p className="text-lg font-medium">
            {student.fullName} <span className="text-sm font-normal text-muted-foreground">({student.studentNumber})</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {student.className
              ? `${student.className}${student.sectionName ? `, section ${student.sectionName}` : ""}${student.rollNumber ? `, roll ${student.rollNumber}` : ""} · ${student.academicYearName}`
              : "Not enrolled"}
          </p>
        </div>
        {check.openTransfer ? (
          <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            A transfer to {check.openTransfer.toBranch.name} is already open ({statusLabels[check.openTransfer.status]}).
            Finish or cancel it first.
          </p>
        ) : (
          <>
            {check.dues > 0 ? (
              <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                Unpaid fees: {check.dues.toLocaleString("en-IN")} taka. Collect them before the TC, or a user with
                fees.approve can waive them with a reason{mode === "transfer" ? " when approving" : ""}.
              </p>
            ) : (
              <p className="text-sm text-green-700">No unpaid fees.</p>
            )}
            <div className="flex flex-wrap gap-2" role="tablist">
              <Button onClick={() => setMode("leaving")} type="button" variant={mode === "leaving" ? "default" : "outline"}>
                Leaving the institution
              </Button>
              <Button onClick={() => setMode("transfer")} type="button" variant={mode === "transfer" ? "default" : "outline"}>
                Transfer to another branch
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {mode === "transfer" ? (
                <Field id="tc-to-branch" label="Move to branch">
                  <select
                    className={selectClassName}
                    id="tc-to-branch"
                    onChange={(event) => setForm({ ...form, toBranchId: event.target.value })}
                    value={form.toBranchId}
                  >
                    <option value="">Choose</option>
                    {check.branches.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field id="tc-date" label={mode === "leaving" ? "Date of leaving" : "Moves from"}>
                <Input
                  id="tc-date"
                  max={mode === "leaving" ? today : undefined}
                  onChange={(event) => setForm({ ...form, date: event.target.value })}
                  type="date"
                  value={form.date}
                />
              </Field>
              <Field id="tc-reason" label="Reason">
                <Input
                  id="tc-reason"
                  maxLength={500}
                  onChange={(event) => setForm({ ...form, reason: event.target.value })}
                  placeholder={mode === "leaving" ? "Admitted to another school" : "Family moved"}
                  value={form.reason}
                />
              </Field>
              {mode === "leaving" ? (
                <Field id="tc-conduct" label="Conduct and character">
                  <Input
                    id="tc-conduct"
                    maxLength={100}
                    onChange={(event) => setForm({ ...form, conduct: event.target.value })}
                    value={form.conduct}
                  />
                </Field>
              ) : null}
              {mode === "leaving" && check.dues > 0 ? (
                <Field id="tc-waiver" label="Reason for waiving unpaid fees">
                  <Input
                    id="tc-waiver"
                    maxLength={500}
                    onChange={(event) => setForm({ ...form, waiver: event.target.value })}
                    value={form.waiver}
                  />
                </Field>
              ) : null}
            </div>
            <div className="flex gap-2">
              {mode === "leaving" ? (
                <Button
                  disabled={busy || !ready || !can("students.approve")}
                  onClick={() => leavingMutation.mutate()}
                  type="button"
                >
                  Issue TC
                </Button>
              ) : (
                <Button
                  disabled={busy || !ready || !can("students.update")}
                  onClick={() => requestMutation.mutate()}
                  type="button"
                >
                  Request transfer
                </Button>
              )}
              <Button onClick={() => setStudentId(null)} type="button" variant="outline">
                Choose another student
              </Button>
            </div>
            {mode === "leaving" && !can("students.approve") ? (
              <p className="text-sm text-muted-foreground">Issuing a TC needs the students approve permission.</p>
            ) : null}
          </>
        )}
      </div>
    );
  };

  if (studentId) {
    return (
      <div className="space-y-4">
        {checkQuery.isPending ? <LoadingState label="Checking the student" /> : null}
        {checkQuery.isError ? (
          <ErrorState description={transferMessage(checkQuery.error, "Please try again.")} title="The student could not be checked" />
        ) : null}
        {checkQuery.data ? renderStudent(checkQuery.data.data) : null}
      </div>
    );
  }

  const results = searchQuery.data?.data ?? [];
  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <Field id="tc-search" label="Find a student">
          <Input
            id="tc-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, student ID or phone (at least 2 letters)"
            value={search}
          />
        </Field>
      </div>
      {searchQuery.isFetching ? <LoadingState label="Searching" /> : null}
      {search.trim().length >= 2 && searchQuery.data && results.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active student matches.</p>
      ) : null}
      {results.length > 0 ? (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <tbody className="divide-y divide-border">
              {results.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2 font-medium">{entry.fullName}</td>
                  <td className="px-3 py-2 text-muted-foreground">{entry.studentNumber}</td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      onClick={() => {
                        setForm({ date: today, reason: "", conduct: "Good", waiver: "", toBranchId: "" });
                        setMode("leaving");
                        setStudentId(entry.id);
                      }}
                      size="sm"
                      type="button"
                    >
                      Choose
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};

export { IssueTcPanel };
