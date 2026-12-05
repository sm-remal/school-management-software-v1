"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { listClasses } from "@/features/classes/client/class-api";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { statusLabels, type TransferView } from "../types/transfer.types";
import { acceptTransfer, approveTransfer, closeTransfer, listTransfers, printTc } from "./transfer-api";
import { ReasonForm, type TransferPanelProps, transferMessage } from "./transfer-shared";

// Transfers out of this branch (approve with the TC, or cancel) and into it
// (accept into a class, or reject).

type Action =
  | Readonly<{ kind: "approve"; transfer: TransferView }>
  | Readonly<{ kind: "cancel"; transfer: TransferView }>
  | Readonly<{ kind: "reject"; transfer: TransferView }>
  | Readonly<{ kind: "accept"; transfer: TransferView }>;

const TransferTable = ({
  transfers,
  actions,
}: Readonly<{ transfers: readonly TransferView[]; actions: (transfer: TransferView) => React.ReactNode }>) => (
  <div className="overflow-x-auto border border-border bg-card">
    <table className="min-w-full text-left text-sm">
      <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <tr>
          <th className="px-3 py-2">Student</th>
          <th className="px-3 py-2">From → to</th>
          <th className="px-3 py-2">Moves from</th>
          <th className="px-3 py-2">State</th>
          <th className="px-3 py-2">TC</th>
          <th className="px-3 py-2" />
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {transfers.map((transfer) => (
          <tr key={transfer.id}>
            <td className="px-3 py-2">
              <span className="font-medium">{transfer.student.fullName}</span>
              <span className="block text-xs text-muted-foreground">
                {transfer.student.studentNumber}
                {transfer.toStudentNumber ? ` → ${transfer.toStudentNumber}` : ""}
              </span>
            </td>
            <td className="px-3 py-2">
              {transfer.fromBranch.name} → {transfer.toBranch.name}
              {transfer.reason ? <span className="block text-xs text-muted-foreground">{transfer.reason}</span> : null}
            </td>
            <td className="px-3 py-2">{transfer.effectiveDate ?? "—"}</td>
            <td className="px-3 py-2">
              {statusLabels[transfer.status]}
              {transfer.closedReason ? (
                <span className="block text-xs text-muted-foreground">
                  {transfer.closedByName ? `${transfer.closedByName}: ` : ""}
                  {transfer.closedReason}
                </span>
              ) : null}
            </td>
            <td className="px-3 py-2">{transfer.tc?.documentNo ?? "—"}</td>
            <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">{actions(transfer)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const AcceptForm = ({
  accessToken,
  branchId,
  transfer,
  busy,
  onAccept,
  onBack,
}: Readonly<{
  accessToken: string;
  branchId: string;
  transfer: TransferView;
  busy: boolean;
  onAccept: (body: { academicYearId: string; classId: string; sectionId: string | null; rollNumber: string | null }) => void;
  onBack: () => void;
}>) => {
  const [place, setPlace] = useState({ academicYearId: "", classId: "", sectionId: "", rollNumber: "" });
  const yearsQuery = useQuery({
    queryKey: queryKeys.academicYears.list(branchId),
    queryFn: () => listAcademicYears(branchId, accessToken),
  });
  const classesQuery = useQuery({
    queryKey: queryKeys.classes.list(branchId),
    queryFn: () => listClasses(branchId, accessToken),
  });
  const sectionsQuery = useQuery({
    enabled: Boolean(place.academicYearId && place.classId),
    queryKey: queryKeys.sections.list(branchId, place.academicYearId, place.classId),
    queryFn: () => listSections(branchId, place.academicYearId, place.classId, accessToken),
  });
  const years = (yearsQuery.data?.data ?? []).filter((year) => year.status === "ACTIVE");
  const classes = (classesQuery.data?.data ?? []).filter((entry) => entry.status === "ACTIVE");
  return (
    <form
      className="space-y-3 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (place.academicYearId && place.classId) {
          onAccept({
            academicYearId: place.academicYearId,
            classId: place.classId,
            sectionId: place.sectionId || null,
            rollNumber: place.rollNumber.trim() || null,
          });
        }
      }}
    >
      <p className="font-medium">
        Accept {transfer.student.fullName} from {transfer.fromBranch.name}
      </p>
      <p className="text-sm text-muted-foreground">
        A new student record is made in this branch with a new student ID; the guardians are copied. The photo needs to be
        uploaded again.
      </p>
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="accept-year" label="Academic year">
          <select
            className={selectClassName}
            id="accept-year"
            onChange={(event) => setPlace({ ...place, academicYearId: event.target.value, sectionId: "" })}
            value={place.academicYearId}
          >
            <option value="">Choose</option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="accept-class" label="Class">
          <select
            className={selectClassName}
            id="accept-class"
            onChange={(event) => setPlace({ ...place, classId: event.target.value, sectionId: "" })}
            value={place.classId}
          >
            <option value="">Choose</option>
            {classes.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="accept-section" label="Section (optional)">
          <select
            className={selectClassName}
            id="accept-section"
            onChange={(event) => setPlace({ ...place, sectionId: event.target.value })}
            value={place.sectionId}
          >
            <option value="">None</option>
            {(sectionsQuery.data?.data ?? []).map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="accept-roll" label="Roll (optional)">
          <Input
            id="accept-roll"
            maxLength={20}
            onChange={(event) => setPlace({ ...place, rollNumber: event.target.value })}
            value={place.rollNumber}
          />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button disabled={busy || !place.academicYearId || !place.classId} type="submit">
          Accept
        </Button>
        <Button onClick={onBack} type="button" variant="outline">
          Back
        </Button>
      </div>
    </form>
  );
};

const TransferLists = ({
  direction,
  accessToken,
  requireCsrf,
  branchId,
  can,
  onChanged,
  onError,
}: TransferPanelProps & Readonly<{ direction: "out" | "in" }>) => {
  const [action, setAction] = useState<Action | null>(null);
  const [approve, setApprove] = useState({ conduct: "Good", waiver: "" });
  const listQuery = useQuery({
    queryKey: queryKeys.transfers.list(branchId, direction),
    queryFn: () => listTransfers(branchId, direction, accessToken),
  });

  const done = async (message: string) => {
    setAction(null);
    await onChanged(message);
  };
  const mutation = useMutation({
    mutationFn: async (input: { action: Action; reason?: string; accept?: Parameters<typeof acceptTransfer>[2] }) => {
      const { transfer } = input.action;
      switch (input.action.kind) {
        case "approve":
          return approveTransfer(
            branchId,
            transfer.id,
            { conduct: approve.conduct.trim() || "Good", duesWaiverReason: approve.waiver.trim() || null },
            accessToken,
            requireCsrf(),
          );
        case "cancel":
        case "reject":
          return closeTransfer(input.action.kind, branchId, transfer.id, input.reason ?? "", accessToken, requireCsrf());
        case "accept":
          return acceptTransfer(branchId, transfer.id, input.accept as Parameters<typeof acceptTransfer>[2], accessToken, requireCsrf());
      }
    },
    onSuccess: async (response, input) => {
      const view = response.data;
      const messages = {
        approve: `Approved: TC ${view.tc?.documentNo ?? ""} issued. ${view.toBranch.name} can now accept ${view.student.fullName}.`,
        cancel: `The transfer of ${view.student.fullName} was cancelled${view.tc ? " and its TC cancelled" : ""}.`,
        reject: `The transfer of ${view.student.fullName} was rejected; the student stays in ${view.fromBranch.name}.`,
        accept: `${view.student.fullName} joined this branch as ${view.toStudentNumber ?? "a new student"}.`,
      } as const;
      await done(messages[input.action.kind]);
    },
    onError: (error) => onError(transferMessage(error, "Not done.")),
  });
  const printMutation = useMutation({
    mutationFn: (issueId: string) => printTc(branchId, issueId, accessToken, requireCsrf()),
    onError: (error) => onError(transferMessage(error, "The TC could not be printed.")),
  });

  const transfers = listQuery.data?.data ?? [];
  const approver = can("students.approve");

  const renderAction = () => {
    if (!action) return null;
    const busy = mutation.isPending;
    if (action.kind === "approve") {
      return (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate({ action });
          }}
        >
          <p className="font-medium">
            Approve the transfer of {action.transfer.student.fullName} to {action.transfer.toBranch.name} and issue the TC
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="approve-conduct" label="Conduct and character">
              <Input
                id="approve-conduct"
                maxLength={100}
                onChange={(event) => setApprove({ ...approve, conduct: event.target.value })}
                value={approve.conduct}
              />
            </Field>
            <Field id="approve-waiver" label="Reason for waiving unpaid fees (only if any)">
              <Input
                id="approve-waiver"
                maxLength={500}
                onChange={(event) => setApprove({ ...approve, waiver: event.target.value })}
                value={approve.waiver}
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button disabled={busy} type="submit">
              Approve and issue TC
            </Button>
            <Button onClick={() => setAction(null)} type="button" variant="outline">
              Back
            </Button>
          </div>
        </form>
      );
    }
    if (action.kind === "accept") {
      return (
        <AcceptForm
          accessToken={accessToken}
          branchId={branchId}
          busy={busy}
          onAccept={(body) => mutation.mutate({ action, accept: body })}
          onBack={() => setAction(null)}
          transfer={action.transfer}
        />
      );
    }
    return (
      <ReasonForm
        busy={busy}
        confirm={action.kind === "cancel" ? "Cancel transfer" : "Reject transfer"}
        hint={
          action.transfer.tc
            ? `TC ${action.transfer.tc.documentNo} will be cancelled and the student stays in ${action.transfer.fromBranch.name}.`
            : undefined
        }
        onBack={() => setAction(null)}
        onConfirm={(reason) => mutation.mutate({ action, reason })}
        title={`${action.kind === "cancel" ? "Cancel" : "Reject"} the transfer of ${action.transfer.student.fullName}`}
      />
    );
  };

  return (
    <div className="space-y-4">
      {renderAction()}
      {listQuery.isPending ? <LoadingState label="Loading transfers" /> : null}
      {listQuery.isError ? (
        <ErrorState description={transferMessage(listQuery.error, "Please try again.")} title="Transfers could not be loaded" />
      ) : null}
      {listQuery.data && transfers.length === 0 ? (
        <EmptyState
          description={direction === "out" ? "Request one from the Issue TC tab." : "Transfers into this branch appear here once the old branch approves them."}
          title={direction === "out" ? "No transfers out" : "No transfers in"}
        />
      ) : null}
      {transfers.length > 0 ? (
        <TransferTable
          actions={(transfer) => (
            <>
              {transfer.tc && transfer.status !== "REJECTED" && transfer.status !== "CANCELLED" && direction === "out" ? (
                <Button
                  disabled={printMutation.isPending}
                  onClick={() => printMutation.mutate(transfer.tc?.id ?? "")}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Print TC
                </Button>
              ) : null}
              {approver && !action && direction === "out" && transfer.status === "REQUESTED" ? (
                <Button onClick={() => setAction({ kind: "approve", transfer })} size="sm" type="button">
                  Approve
                </Button>
              ) : null}
              {approver && !action && direction === "out" && (transfer.status === "REQUESTED" || transfer.status === "APPROVED") ? (
                <Button onClick={() => setAction({ kind: "cancel", transfer })} size="sm" type="button" variant="outline">
                  Cancel
                </Button>
              ) : null}
              {approver && !action && direction === "in" && transfer.status === "APPROVED" ? (
                <>
                  <Button onClick={() => setAction({ kind: "accept", transfer })} size="sm" type="button">
                    Accept
                  </Button>
                  <Button onClick={() => setAction({ kind: "reject", transfer })} size="sm" type="button" variant="outline">
                    Reject
                  </Button>
                </>
              ) : null}
            </>
          )}
          transfers={transfers}
        />
      ) : null}
    </div>
  );
};

export { TransferLists };
