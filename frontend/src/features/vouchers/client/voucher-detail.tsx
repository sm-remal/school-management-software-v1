"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { accountingMessage, today } from "@/features/accounting/client/accounting-shared";
import { taka } from "@/features/accounting/types/accounting.types";
import { loadPrintHeader } from "@/features/organization/client/print-header";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { printedOn, printPage } from "@/lib/client/print-window";
import { queryKeys } from "@/lib/client/query-keys";
import { partyLabel, statusLabels, typeLabels, type Voucher, voucherHtml } from "../types/voucher.types";
import { cancelVoucher, getVoucher, postVoucher, reverseVoucher } from "./voucher-api";

// One voucher with its lines and what can be done with it (step 9b).

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  branchName: string;
  voucherId: string;
  requireCsrf: () => string;
  can: (code: string) => boolean;
  onEdit: (voucher: Voucher) => void;
  onOpen: (voucherId: string) => void;
  onChanged: () => Promise<void>;
  onBack: () => void;
}>;

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(
        new Date(iso),
      )
    : "";

const VoucherDetail = ({
  accessToken,
  branchId,
  branchName,
  voucherId,
  requireCsrf,
  can,
  onEdit,
  onOpen,
  onChanged,
  onBack,
}: Props) => {
  const [action, setAction] = useState<"cancel" | "reverse" | null>(null);
  const [reason, setReason] = useState("");
  const [reverseDate, setReverseDate] = useState(today());
  const [error, setError] = useState<string | null>(null);

  const voucherQuery = useQuery({
    queryKey: queryKeys.vouchers.detail(branchId, voucherId),
    queryFn: () => getVoucher(branchId, voucherId, accessToken),
  });
  const done = async () => {
    setAction(null);
    setReason("");
    setError(null);
    await onChanged();
  };

  const postMutation = useMutation({
    mutationFn: () => postVoucher(branchId, voucherId, accessToken, requireCsrf()),
    onSuccess: done,
    onError: (mutationError) => setError(accountingMessage(mutationError, "The voucher could not be posted.")),
  });
  const cancelMutation = useMutation({
    mutationFn: () => cancelVoucher(branchId, voucherId, reason.trim(), accessToken, requireCsrf()),
    onSuccess: done,
    onError: (mutationError) => setError(accountingMessage(mutationError, "The voucher could not be cancelled.")),
  });
  const reverseMutation = useMutation({
    mutationFn: () =>
      reverseVoucher(branchId, voucherId, { reason: reason.trim(), date: reverseDate }, accessToken, requireCsrf()),
    onSuccess: done,
    onError: (mutationError) => setError(accountingMessage(mutationError, "The voucher could not be reversed.")),
  });
  const printMutation = useMutation({
    mutationFn: (voucher: Voucher) =>
      printPage("voucher", async () => voucherHtml(voucher, await loadPrintHeader(accessToken), branchName, printedOn())),
    onError: (mutationError) => setError(accountingMessage(mutationError, "The voucher could not be printed.")),
  });

  if (voucherQuery.isPending) return <LoadingState label="Loading the voucher" />;
  if (voucherQuery.isError) {
    return (
      <ErrorState description={accountingMessage(voucherQuery.error, "Please try again.")} title="The voucher could not be loaded" />
    );
  }
  const voucher = voucherQuery.data.data;
  const isDraft = voucher.status === "DRAFT";
  const canReverse = voucher.status === "POSTED" && voucher.reversalOf === null && can("accounting.approve");
  const reasonOk = reason.trim().length >= 3;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button onClick={onBack} type="button" variant="outline">
          Back to the list
        </Button>
        <div className="flex flex-wrap gap-2">
          {isDraft && can("accounting.create") ? (
            <Button onClick={() => onEdit(voucher)} type="button" variant="outline">
              Edit
            </Button>
          ) : null}
          {isDraft && can("accounting.approve") ? (
            <ConfirmActionButton
              confirmLabel="Yes, post"
              confirmMessage="Post this voucher? A posted voucher cannot be changed, only reversed."
              disabled={postMutation.isPending}
              onConfirm={() => postMutation.mutate()}
              type="button"
            >
              Post
            </ConfirmActionButton>
          ) : null}
          {isDraft && can("accounting.create") ? (
            <Button onClick={() => setAction("cancel")} type="button" variant="outline">
              Cancel draft
            </Button>
          ) : null}
          {canReverse ? (
            <Button onClick={() => setAction("reverse")} type="button" variant="outline">
              Reverse
            </Button>
          ) : null}
          <Button disabled={printMutation.isPending} onClick={() => printMutation.mutate(voucher)} type="button" variant="outline">
            Print
          </Button>
        </div>
      </div>

      {action ? (
        <form
          className="space-y-3 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!reasonOk) return;
            if (action === "cancel") cancelMutation.mutate();
            else reverseMutation.mutate();
          }}
        >
          <p className="font-medium">{action === "cancel" ? `Cancel draft ${voucher.voucherNo}` : `Reverse ${voucher.voucherNo}`}</p>
          <p className="text-sm text-muted-foreground">
            {action === "cancel"
              ? "The draft keeps its number and shows as cancelled."
              : "A new posted voucher with the debits and credits swapped cancels this one out. This voucher stays on record as reversed."}
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <Field id="voucher-reason" label="Reason">
                <Input id="voucher-reason" maxLength={500} onChange={(event) => setReason(event.target.value)} value={reason} />
              </Field>
            </div>
            {action === "reverse" ? (
              <Field id="voucher-reverse-date" label="Reversal date">
                <Input
                  id="voucher-reverse-date"
                  max={today()}
                  min={voucher.date}
                  onChange={(event) => setReverseDate(event.target.value)}
                  type="date"
                  value={reverseDate}
                />
              </Field>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button disabled={!reasonOk || cancelMutation.isPending || reverseMutation.isPending} type="submit">
              {action === "cancel" ? "Cancel the draft" : "Reverse the voucher"}
            </Button>
            <Button onClick={() => setAction(null)} type="button" variant="outline">
              Close
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}

      <div className="space-y-4 border border-border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {typeLabels[voucher.type]} voucher {voucher.voucherNo}
          </h2>
          <span className={voucher.status === "POSTED" ? "font-medium text-emerald-700" : "font-medium text-muted-foreground"}>
            {statusLabels[voucher.status]}
          </span>
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Date</dt>
            <dd>{voucher.date}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{partyLabel(voucher.type)}</dt>
            <dd>{voucher.partyName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Cheque / transaction no.</dt>
            <dd>{voucher.reference ?? "—"}</dd>
          </div>
          <div className="md:col-span-3">
            <dt className="text-muted-foreground">Narration</dt>
            <dd>{voucher.narration ?? "—"}</dd>
          </div>
        </dl>
        <div className="overflow-x-auto border border-border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Account</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2 text-right">Debit (৳)</th>
                <th className="px-3 py-2 text-right">Credit (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {voucher.lines.map((line) => (
                <tr key={line.id}>
                  <td className="px-3 py-2 font-mono text-xs">{line.code}</td>
                  <td className="px-3 py-2">{line.name}</td>
                  <td className="px-3 py-2">{line.description ?? ""}</td>
                  <td className="px-3 py-2 text-right">{line.debit ? taka(line.debit) : ""}</td>
                  <td className="px-3 py-2 text-right">{line.credit ? taka(line.credit) : ""}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border font-semibold">
              <tr>
                <td className="px-3 py-2" colSpan={3}>
                  Total
                </td>
                <td className="px-3 py-2 text-right">{taka(voucher.totalDebit)}</td>
                <td className="px-3 py-2 text-right">{taka(voucher.totalCredit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <ul className="space-y-1 text-sm text-muted-foreground">
          <li>
            Made by {voucher.createdByName ?? "—"} on {when(voucher.createdAt)}
            {voucher.fiscalYearName ? ` · fiscal year ${voucher.fiscalYearName}` : ""}
          </li>
          {voucher.postedAt ? (
            <li>
              Posted by {voucher.postedByName ?? "—"} on {when(voucher.postedAt)}
            </li>
          ) : null}
          {voucher.cancelledAt ? (
            <li>
              Cancelled by {voucher.cancelledByName ?? "—"} on {when(voucher.cancelledAt)}: {voucher.reason}
            </li>
          ) : null}
          {voucher.status === "REVERSED" ? <li>Reversed: {voucher.reason}</li> : null}
          {voucher.reversedBy ? (
            <li>
              Reversed by{" "}
              <button className="underline" onClick={() => onOpen(voucher.reversedBy?.id ?? "")} type="button">
                {voucher.reversedBy.voucherNo}
              </button>
            </li>
          ) : null}
          {voucher.reversalOf ? (
            <li>
              Reverses{" "}
              <button className="underline" onClick={() => onOpen(voucher.reversalOf?.id ?? "")} type="button">
                {voucher.reversalOf.voucherNo}
              </button>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
};

export { VoucherDetail };
