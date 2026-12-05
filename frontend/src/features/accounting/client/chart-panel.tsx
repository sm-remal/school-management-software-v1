"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import {
  type AccountChanges,
  type AccountRow,
  type AccountType,
  defaultType,
  natureLabels,
  natureOfCode,
  parentChoices,
  typeLabels,
  typesByNature,
} from "../types/accounting.types";
import {
  createAccount,
  deleteAccount,
  listAccounts,
  loadStandardChart,
  setAccountStatus,
  updateAccount,
} from "./accounting-api";
import { type AccountingPanelProps, accountingMessage } from "./accounting-shared";

// Chart of accounts (step 9a). Groups hold accounts; ledgers take entries.
// The first digit of the code gives the nature.

type Form = { code: string; name: string; isGroup: boolean; parentId: string; accountType: AccountType | "" };
const emptyForm: Form = { code: "", name: "", isGroup: false, parentId: "", accountType: "" };

type Editing = Readonly<{ mode: "create" } | { mode: "edit"; account: AccountRow }>;

const ChartPanel = ({ accessToken, branchId, requireCsrf, can }: AccountingPanelProps) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounting.accounts(branchId),
    queryFn: () => listAccounts(branchId, accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.accounting.all(branchId) });
  const done = async (message: string | null = null) => {
    await refresh();
    setError(null);
    setNotice(message);
  };

  const close = () => {
    setEditing(null);
    setError(null);
  };
  const open = (next: Editing) => {
    setError(null);
    setNotice(null);
    setEditing(next);
    setForm(
      next.mode === "edit"
        ? {
            code: next.account.code,
            name: next.account.name,
            isGroup: next.account.isGroup,
            parentId: next.account.parentId ?? "",
            accountType: next.account.accountType ?? "",
          }
        : emptyForm,
    );
  };

  const standardMutation = useMutation({
    mutationFn: () => loadStandardChart(branchId, accessToken, requireCsrf()),
    onSuccess: async (response) => done(`${response.data.created} accounts were added. Add your bank ledgers under 1200.`),
    onError: (mutationError) => setError(accountingMessage(mutationError, "The standard chart could not be loaded.")),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const nature = natureOfCode(form.code);
      const type = form.isGroup ? null : form.accountType || (nature ? defaultType(nature) : null);
      if (editing?.mode !== "edit") {
        return createAccount(
          branchId,
          {
            code: form.code.trim(),
            name: form.name.trim(),
            parentId: form.parentId || null,
            isGroup: form.isGroup,
            accountType: type,
          },
          accessToken,
          requireCsrf(),
        );
      }
      // Send only what changed.
      const before = editing.account;
      const changes: { -readonly [K in keyof AccountChanges]: AccountChanges[K] } = {};
      if (form.code.trim() !== before.code) changes.code = form.code.trim();
      if (form.name.trim() !== before.name) changes.name = form.name.trim();
      if ((form.parentId || null) !== before.parentId) changes.parentId = form.parentId || null;
      if (!before.isGroup && form.accountType && form.accountType !== before.accountType) {
        changes.accountType = form.accountType;
      }
      return updateAccount(
        branchId,
        before.id,
        Object.keys(changes).length > 0 ? changes : { name: form.name.trim() },
        accessToken,
        requireCsrf(),
      );
    },
    onSuccess: async () => {
      await done();
      close();
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The account could not be saved.")),
  });
  const statusMutation = useMutation({
    mutationFn: (account: AccountRow) =>
      setAccountStatus(branchId, account.id, !account.isActive, accessToken, requireCsrf()),
    onSuccess: async () => done(),
    onError: (mutationError) => setError(accountingMessage(mutationError, "The account could not be changed.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (account: AccountRow) => deleteAccount(branchId, account.id, accessToken, requireCsrf()),
    onSuccess: async () => done(),
    onError: (mutationError) => setError(accountingMessage(mutationError, "The account could not be deleted.")),
  });

  if (accountsQuery.isPending) return <LoadingState label="Loading the chart of accounts" />;
  if (accountsQuery.isError) {
    return (
      <ErrorState
        description={accountingMessage(accountsQuery.error, "Please try again.")}
        title="The chart of accounts could not be loaded"
      />
    );
  }
  const accounts = accountsQuery.data.data;
  const editingAccount = editing?.mode === "edit" ? editing.account : null;
  const nature = natureOfCode(form.code);
  const parents = parentChoices(accounts, nature, editingAccount);
  const parentOk = form.parentId === "" || parents.some((account) => account.id === form.parentId);
  const types = nature ? typesByNature[nature] : [];
  const used = editingAccount !== null && editingAccount.usageCount > 0;
  // A used account, or a group with accounts under it, keeps the code's
  // first digit; the server refuses the change anyway.
  const digitLocked = editingAccount !== null && (used || editingAccount.childCount > 0);
  const digitOk = !digitLocked || form.code.trim().charAt(0) === editingAccount?.code.charAt(0);
  const ready = nature !== null && digitOk && parentOk && form.name.trim().length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Codes are four digits. The first digit gives the nature: 1 asset, 2 liability, 3 fund, 4 income, 5 expense.
          Groups only hold other accounts; entries go to ledgers. Cash and bank ledgers are the ones payments and receipts
          go through.
        </p>
        <div className="flex gap-2">
          {can("accounting.create") && accounts.length === 0 && !editing ? (
            <Button disabled={standardMutation.isPending} onClick={() => standardMutation.mutate()} type="button">
              Load the standard chart
            </Button>
          ) : null}
          {can("accounting.create") && !editing ? (
            <Button
              onClick={() => open({ mode: "create" })}
              type="button"
              variant={accounts.length === 0 ? "outline" : "default"}
            >
              Add account
            </Button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <form
          className="space-y-4 border border-border bg-card p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) saveMutation.mutate();
          }}
        >
          <p className="font-medium">
            {editing.mode === "edit" ? `Change ${editing.account.code} ${editing.account.name}` : "New account"}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="account-code" label="Code">
              <Input
                id="account-code"
                inputMode="numeric"
                maxLength={4}
                onChange={(event) => {
                  // A new nature needs a new group and type; the same nature keeps them.
                  const sameNature = natureOfCode(event.target.value) === nature;
                  setForm({
                    ...form,
                    code: event.target.value,
                    ...(sameNature ? {} : { parentId: "", accountType: "" }),
                  });
                }}
                placeholder="1210"
                value={form.code}
              />
            </Field>
            <Field id="account-name" label="Name">
              <Input
                id="account-name"
                maxLength={120}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Sonali Bank, Mugda branch"
                value={form.name}
              />
            </Field>
            <Field id="account-kind" label="Kind">
              <select
                className={selectClassName}
                disabled={editing.mode === "edit"}
                id="account-kind"
                onChange={(event) => setForm({ ...form, isGroup: event.target.value === "GROUP", accountType: "" })}
                value={form.isGroup ? "GROUP" : "LEDGER"}
              >
                <option value="LEDGER">Ledger (takes entries)</option>
                <option value="GROUP">Group (holds other accounts)</option>
              </select>
            </Field>
            <Field id="account-parent" label="Under group">
              <select
                className={selectClassName}
                disabled={nature === null}
                id="account-parent"
                onChange={(event) => setForm({ ...form, parentId: event.target.value })}
                value={parentOk ? form.parentId : ""}
              >
                <option value="">None (top level)</option>
                {parents.map((account) => (
                  <option key={account.id} value={account.id}>
                    {`${"— ".repeat(account.depth - 1)}${account.code} ${account.name}`}
                  </option>
                ))}
              </select>
            </Field>
            {form.isGroup ? null : (
              <Field id="account-type" label="Ledger type">
                <select
                  className={selectClassName}
                  disabled={nature === null || used}
                  id="account-type"
                  onChange={(event) => setForm({ ...form, accountType: event.target.value as AccountType })}
                  value={form.accountType || (nature ? defaultType(nature) : "")}
                >
                  {types.map((type) => (
                    <option key={type} value={type}>
                      {typeLabels[type]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {nature ? (
            <p className="text-sm text-muted-foreground">Nature: {natureLabels[nature]}</p>
          ) : (
            <p className="text-sm text-destructive">The code needs four digits starting with 1 to 5.</p>
          )}
          {digitOk ? null : (
            <p className="text-sm text-destructive">
              This account is in use or has accounts under it, so its code must keep the first digit{" "}
              {editingAccount?.code.charAt(0)}.
            </p>
          )}
          {used && !form.isGroup ? (
            <p className="text-sm text-muted-foreground">The ledger is already used, so its type cannot change.</p>
          ) : null}
          <div className="flex gap-2">
            <Button disabled={!ready || saveMutation.isPending} type="submit">
              Save
            </Button>
            <Button onClick={close} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <ErrorState description={error} title="Not done" /> : null}
      {notice ? <p className="text-sm text-emerald-700">{notice}</p> : null}

      {accounts.length === 0 ? (
        <EmptyState
          description="Load the standard chart to start with the usual school accounts, or add accounts one by one."
          title="No accounts in this branch"
        />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Nature</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Used</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {accounts.map((account) => (
                <tr
                  className={[
                    // Groups get a soft orange band.
                    account.isGroup ? "bg-orange-50" : "",
                    account.isActive ? "" : "text-muted-foreground",
                  ].join(" ")}
                  key={account.id}
                >
                  <td className="px-4 py-3 font-mono text-xs">{account.code}</td>
                  <td
                    className={account.isGroup ? "px-4 py-3 font-semibold" : "px-4 py-3"}
                    style={{ paddingLeft: `${1 + (account.depth - 1) * 1.5}rem` }}
                  >
                    {account.name}
                  </td>
                  <td className="px-4 py-3">{natureLabels[account.nature]}</td>
                  <td className="px-4 py-3">
                    {account.isGroup ? "Group" : `Ledger · ${typeLabels[account.accountType ?? "OTHER"]}`}
                  </td>
                  <td className="px-4 py-3">{account.isActive ? "Active" : "Inactive"}</td>
                  <td className="px-4 py-3">{account.usageCount > 0 ? "Yes" : "—"}</td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    {can("accounting.update") ? (
                      <Button
                        onClick={() => open({ mode: "edit", account })}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Edit
                      </Button>
                    ) : null}
                    {can("accounting.deactivate") ? (
                      <Button
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate(account)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {account.isActive ? "Make inactive" : "Make active"}
                      </Button>
                    ) : null}
                    {can("accounting.deactivate") && account.childCount === 0 && account.usageCount === 0 ? (
                      <ConfirmActionButton
                        confirmLabel="Yes, delete"
                        confirmMessage={`Delete ${account.code} ${account.name}?`}
                        disabled={deleteMutation.isPending}
                        onConfirm={() => deleteMutation.mutate(account)}
                        size="sm"
                        type="button"
                        variant="destructive"
                      >
                        Delete
                      </ConfirmActionButton>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export { ChartPanel };
