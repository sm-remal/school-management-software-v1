"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type FiscalYear, type FiscalYearChanges, suggestFiscalYear } from "../types/accounting.types";
import { createFiscalYear, deleteFiscalYear, listFiscalYears, updateFiscalYear } from "./accounting-api";
import { type AccountingPanelProps, accountingMessage, today } from "./accounting-shared";
import { CarryForwardPanel } from "./carry-forward-panel";

// Fiscal years (step 9a): at most twelve months each, never overlapping. A
// closed year takes no new vouchers or opening balances until it is reopened.

type Form = { name: string; startDate: string; endDate: string };
type Editing = Readonly<{ mode: "create" } | { mode: "edit"; year: FiscalYear }>;

const FiscalYearsPanel = ({ accessToken, branchId, requireCsrf, can }: AccountingPanelProps) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>({ name: "", startDate: "", endDate: "" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [carrying, setCarrying] = useState<FiscalYear | null>(null);

  const yearsQuery = useQuery({
    queryKey: queryKeys.accounting.fiscalYears(branchId),
    queryFn: () => listFiscalYears(branchId, accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.accounting.all(branchId) });

  const close = () => {
    setEditing(null);
    setError(null);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const input = { name: form.name.trim(), startDate: form.startDate, endDate: form.endDate };
      if (editing?.mode !== "edit") return createFiscalYear(branchId, input, accessToken, requireCsrf());
      const before = editing.year;
      const changes: { -readonly [K in keyof FiscalYearChanges]: FiscalYearChanges[K] } = {};
      if (input.name !== before.name) changes.name = input.name;
      if (input.startDate !== before.startDate) changes.startDate = input.startDate;
      if (input.endDate !== before.endDate) changes.endDate = input.endDate;
      return updateFiscalYear(
        branchId,
        before.id,
        Object.keys(changes).length > 0 ? changes : { name: input.name },
        accessToken,
        requireCsrf(),
      );
    },
    onSuccess: async () => {
      await refresh();
      close();
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The fiscal year could not be saved.")),
  });
  const closeMutation = useMutation({
    mutationFn: (year: FiscalYear) =>
      updateFiscalYear(branchId, year.id, { isClosed: !year.isClosed }, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The fiscal year could not be changed.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (year: FiscalYear) => deleteFiscalYear(branchId, year.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(accountingMessage(mutationError, "The fiscal year could not be deleted.")),
  });

  if (yearsQuery.isPending) return <LoadingState label="Loading fiscal years" />;
  if (yearsQuery.isError) {
    return (
      <ErrorState
        description={accountingMessage(yearsQuery.error, "Please try again.")}
        title="Fiscal years could not be loaded"
      />
    );
  }
  const years = yearsQuery.data.data;
  const open = (next: Editing) => {
    setError(null);
    setEditing(next);
    setForm(
      next.mode === "edit"
        ? { name: next.year.name, startDate: next.year.startDate, endDate: next.year.endDate }
        : suggestFiscalYear(years, today()),
    );
  };
  const ready =
    form.name.trim().length > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.startDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.endDate) &&
    form.startDate <= form.endDate;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-3xl text-sm text-muted-foreground">
          A fiscal year is at most twelve months, usually January to December like the academic year. Years of a branch
          cannot overlap. Close a year when its books are final; it can be reopened if needed. A closed year can carry
          its closing balances into the next year&apos;s opening balances.
        </p>
        {can("accounting.create") && !editing ? (
          <Button onClick={() => open({ mode: "create" })} type="button">
            Add fiscal year
          </Button>
        ) : null}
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
            {editing.mode === "edit" ? `Change fiscal year ${editing.year.name}` : "New fiscal year"}
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <Field id="fiscal-year-name" label="Name">
              <Input
                id="fiscal-year-name"
                maxLength={40}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="2026"
                value={form.name}
              />
            </Field>
            <Field id="fiscal-year-start" label="Start date">
              <Input
                id="fiscal-year-start"
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                type="date"
                value={form.startDate}
              />
            </Field>
            <Field id="fiscal-year-end" label="End date">
              <Input
                id="fiscal-year-end"
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
                type="date"
                value={form.endDate}
              />
            </Field>
          </div>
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
      {carrying ? (
        <CarryForwardPanel
          accessToken={accessToken}
          branchId={branchId}
          can={can}
          key={carrying.id}
          onClose={() => setCarrying(null)}
          onDone={(message) => {
            setCarrying(null);
            setNotice(message);
          }}
          requireCsrf={requireCsrf}
          year={carrying}
        />
      ) : null}

      {years.length === 0 ? (
        <EmptyState description="Add the fiscal year, for example 2026 from 1 January to 31 December." title="No fiscal years" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Opening balances</th>
                <th className="px-4 py-3">Vouchers</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {years.map((year) => (
                <tr key={year.id}>
                  <td className="px-4 py-3 font-medium">{year.name}</td>
                  <td className="px-4 py-3">{year.startDate}</td>
                  <td className="px-4 py-3">{year.endDate}</td>
                  <td className="px-4 py-3">{year.isClosed ? "Closed" : "Open"}</td>
                  <td className="px-4 py-3">{year.openingCount}</td>
                  <td className="px-4 py-3">{year.voucherCount}</td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    {can("accounting.update") && !year.isClosed ? (
                      <Button onClick={() => open({ mode: "edit", year })} size="sm" type="button" variant="outline">
                        Edit
                      </Button>
                    ) : null}
                    {year.isClosed ? (
                      <Button
                        onClick={() => {
                          setNotice(null);
                          setCarrying(year);
                        }}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Carry forward
                      </Button>
                    ) : null}
                    {can("accounting.update") ? (
                      year.isClosed ? (
                        <Button
                          disabled={closeMutation.isPending}
                          onClick={() => closeMutation.mutate(year)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Reopen
                        </Button>
                      ) : (
                        <ConfirmActionButton
                          confirmLabel="Yes, close"
                          confirmMessage={`Close ${year.name}? No vouchers or opening balances can be added until it is reopened.`}
                          disabled={closeMutation.isPending}
                          onConfirm={() => closeMutation.mutate(year)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          Close
                        </ConfirmActionButton>
                      )
                    ) : null}
                    {can("accounting.deactivate") && year.voucherCount + year.openingCount === 0 ? (
                      <ConfirmActionButton
                        confirmLabel="Yes, delete"
                        confirmMessage={`Delete fiscal year ${year.name}?`}
                        disabled={deleteMutation.isPending}
                        onConfirm={() => deleteMutation.mutate(year)}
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

export { FiscalYearsPanel };
