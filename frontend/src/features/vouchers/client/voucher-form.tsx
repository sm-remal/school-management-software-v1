"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listAccounts } from "@/features/accounting/client/accounting-api";
import { accountingMessage, today } from "@/features/accounting/client/accounting-shared";
import { type AccountRow, natureLabels, taka } from "@/features/accounting/types/accounting.types";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import {
  draftsOf,
  type LineDraft,
  partyLabel,
  summarizeLines,
  typeHints,
  typeLabels,
  type Voucher,
  type VoucherType,
  voucherTypes,
} from "../types/voucher.types";
import { createVoucher, postVoucher, updateVoucher } from "./voucher-api";

// The voucher form (step 9b): a new voucher, or a draft being changed. The
// type cannot change after the draft is saved, because the number carries it.

type Props = Readonly<{
  accessToken: string;
  branchId: string;
  requireCsrf: () => string;
  canPost: boolean;
  editing: Voucher | null;
  onDone: (voucher: Voucher) => void;
  onCancel: () => void;
}>;

let lineSerial = 0;
const blankLine = (): LineDraft => ({ key: `n${++lineSerial}`, accountId: "", description: "", debit: "", credit: "" });

const natureOrder = ["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"] as const;

const VoucherForm = ({ accessToken, branchId, requireCsrf, canPost, editing, onDone, onCancel }: Props) => {
  const [type, setType] = useState<VoucherType>(editing?.type ?? "PAYMENT");
  const [date, setDate] = useState(editing?.date ?? today());
  const [partyName, setPartyName] = useState(editing?.partyName ?? "");
  const [reference, setReference] = useState(editing?.reference ?? "");
  const [narration, setNarration] = useState(editing?.narration ?? "");
  const [lines, setLines] = useState<LineDraft[]>(editing ? draftsOf(editing.lines) : [blankLine(), blankLine()]);
  const [error, setError] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounting.accounts(branchId),
    queryFn: () => listAccounts(branchId, accessToken),
  });

  const summary = summarizeLines(lines);
  const invalid = new Set(summary.invalid);
  const ready = summary.ready && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const saveMutation = useMutation({
    mutationFn: async (andPost: boolean) => {
      const details = {
        date,
        narration: narration.trim() || null,
        partyName: partyName.trim() || null,
        reference: reference.trim() || null,
        lines: summary.lines,
      };
      const saved = editing
        ? await updateVoucher(branchId, editing.id, details, accessToken, requireCsrf())
        : await createVoucher(branchId, { ...details, type }, accessToken, requireCsrf());
      if (!andPost) return saved.data;
      try {
        return (await postVoucher(branchId, saved.data.id, accessToken, requireCsrf())).data;
      } catch (postError) {
        // The draft is saved; say so, then show why posting failed.
        throw new Error(`Saved as draft ${saved.data.voucherNo}, but not posted: ${accountingMessage(postError, "posting failed")}`);
      }
    },
    onSuccess: (voucher) => onDone(voucher),
    onError: (mutationError) =>
      setError(
        mutationError instanceof Error && !(mutationError instanceof ApiError)
          ? mutationError.message
          : accountingMessage(mutationError, "The voucher could not be saved."),
      ),
  });

  if (accountsQuery.isPending) return <LoadingState label="Loading accounts" />;
  if (accountsQuery.isError) {
    return (
      <ErrorState description={accountingMessage(accountsQuery.error, "Please try again.")} title="Accounts could not be loaded" />
    );
  }
  const all = accountsQuery.data.data;
  // Active ledgers, plus any inactive one already on the draft so it shows.
  const used = new Set(lines.map((line) => line.accountId));
  const ledgers = all.filter((account) => !account.isGroup && (account.isActive || used.has(account.id)));
  const byNature = (nature: AccountRow["nature"]) => ledgers.filter((account) => account.nature === nature);

  const change = (key: string, patch: Partial<LineDraft>) => {
    setLines(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };
  // Puts the difference on a line's empty side, the usual last step.
  const balanceInto = (key: string) => {
    const difference = summary.difference;
    if (difference === 0) return;
    change(key, difference > 0 ? { credit: String(difference), debit: "" } : { debit: String(-difference), credit: "" });
  };

  return (
    <form
      className="space-y-4 border border-border bg-card p-4"
      // Any change in the form clears the last error, which was about the old values.
      onChange={() => setError(null)}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) saveMutation.mutate(false);
      }}
    >
      <p className="font-medium">{editing ? `Change draft ${editing.voucherNo}` : "New voucher"}</p>
      <div className="grid gap-4 md:grid-cols-4">
        <Field id="voucher-type" label="Type">
          <select
            className={selectClassName}
            disabled={editing !== null}
            id="voucher-type"
            onChange={(event) => setType(event.target.value as VoucherType)}
            value={type}
          >
            {voucherTypes.map((entry) => (
              <option key={entry} value={entry}>
                {typeLabels[entry]} voucher
              </option>
            ))}
          </select>
        </Field>
        <Field id="voucher-date" label="Date">
          <Input id="voucher-date" max={today()} onChange={(event) => setDate(event.target.value)} type="date" value={date} />
        </Field>
        <Field id="voucher-party" label={partyLabel(type)}>
          <Input
            id="voucher-party"
            maxLength={150}
            onChange={(event) => setPartyName(event.target.value)}
            placeholder="Name"
            value={partyName}
          />
        </Field>
        <Field id="voucher-reference" label="Cheque / transaction no.">
          <Input
            id="voucher-reference"
            maxLength={80}
            onChange={(event) => setReference(event.target.value)}
            value={reference}
          />
        </Field>
      </div>
      <p className="text-sm text-muted-foreground">{typeHints[type]}</p>

      <div className="overflow-x-auto border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Account</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2 text-right">Debit (৳)</th>
              <th className="px-3 py-2 text-right">Credit (৳)</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lines.map((line, index) => (
              <tr className={invalid.has(line.key) ? "bg-destructive/10" : undefined} key={line.key}>
                <td className="px-3 py-2">
                  <select
                    aria-label={`Line ${index + 1} account`}
                    className={`${selectClassName} min-w-56`}
                    onChange={(event) => change(line.key, { accountId: event.target.value })}
                    value={line.accountId}
                  >
                    <option value="">Choose a ledger</option>
                    {natureOrder.map((nature) =>
                      byNature(nature).length === 0 ? null : (
                        <optgroup key={nature} label={natureLabels[nature]}>
                          {byNature(nature).map((account) => (
                            <option key={account.id} value={account.id}>
                              {`${account.code} ${account.name}${account.accountType === "CASH" || account.accountType === "BANK" ? ` (${account.accountType === "CASH" ? "cash" : "bank"})` : ""}${account.isActive ? "" : " (inactive)"}`}
                            </option>
                          ))}
                        </optgroup>
                      ),
                    )}
                  </select>
                </td>
                <td className="px-3 py-2">
                  <Input
                    aria-label={`Line ${index + 1} description`}
                    maxLength={200}
                    onChange={(event) => change(line.key, { description: event.target.value })}
                    value={line.description}
                  />
                </td>
                {(["debit", "credit"] as const).map((side) => (
                  <td className="px-3 py-2 text-right" key={side}>
                    <Input
                      aria-label={`Line ${index + 1} ${side}`}
                      className="ml-auto w-32 text-right"
                      inputMode="decimal"
                      onChange={(event) => change(line.key, { [side]: event.target.value })}
                      onDoubleClick={() => balanceInto(line.key)}
                      value={line[side]}
                    />
                  </td>
                ))}
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <Button
                    disabled={lines.length <= 2}
                    onClick={() => setLines(lines.filter((entry) => entry.key !== line.key))}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-border font-semibold">
            <tr>
              <td className="px-3 py-2" colSpan={2}>
                <Button onClick={() => setLines([...lines, blankLine()])} size="sm" type="button" variant="outline">
                  Add line
                </Button>
              </td>
              <td className="px-3 py-2 text-right">{taka(summary.totalDebit)}</td>
              <td className="px-3 py-2 text-right">{taka(summary.totalCredit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {summary.difference === 0 ? null : (
        <p className="text-sm text-destructive">
          Debit and credit differ by ৳{taka(Math.abs(summary.difference))}. Double-click an amount box to put the difference
          there.
        </p>
      )}
      {invalid.size > 0 ? (
        <p className="text-sm text-destructive">
          Fix the marked lines: choose a ledger and fill either debit or credit with a number of at most two decimals.
        </p>
      ) : null}
      <Field id="voucher-narration" label="Narration">
        <Input
          id="voucher-narration"
          maxLength={500}
          onChange={(event) => setNarration(event.target.value)}
          placeholder="What the voucher is for"
          value={narration}
        />
      </Field>
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!ready || saveMutation.isPending} type="submit">
          Save draft
        </Button>
        {canPost ? (
          <Button
            disabled={!ready || saveMutation.isPending}
            onClick={() => saveMutation.mutate(true)}
            type="button"
            variant="outline"
          >
            Save and post
          </Button>
        ) : null}
        <Button onClick={onCancel} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

export { VoucherForm };
