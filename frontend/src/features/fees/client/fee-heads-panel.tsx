"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { type FeeFrequency, type FeeHead, frequencyLabels } from "../types/fee.types";
import { createFeeHead, deleteFeeHead, listFeeHeads, updateFeeHead } from "./fee-api";
import { type FeePanelProps, Field, feeMessage, selectClassName } from "./fee-shared";

// Fee heads (Phase 8 step 1): tuition, admission, exam fee and so on. They are
// the same for every branch.

type Form = { code: string; name: string; description: string; frequency: FeeFrequency; displayOrder: string };
const emptyForm: Form = { code: "", name: "", description: "", frequency: "MONTHLY", displayOrder: "0" };

type Editing = Readonly<{ mode: "create" } | { mode: "edit"; head: FeeHead }>;

const FeeHeadsPanel = ({ accessToken, requireCsrf, can }: FeePanelProps) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const headsQuery = useQuery({ queryKey: queryKeys.fees.heads(), queryFn: () => listFeeHeads(accessToken) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.fees.all() });

  const close = () => {
    setEditing(null);
    setError(null);
  };
  const open = (next: Editing) => {
    setError(null);
    setEditing(next);
    setForm(
      next.mode === "edit"
        ? {
            code: next.head.code,
            name: next.head.name,
            description: next.head.description ?? "",
            frequency: next.head.frequency,
            displayOrder: String(next.head.displayOrder),
          }
        : emptyForm,
    );
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const common = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        frequency: form.frequency,
        displayOrder: Number(form.displayOrder) || 0,
      };
      return editing?.mode === "edit"
        ? updateFeeHead(editing.head.id, common, accessToken, requireCsrf())
        : createFeeHead({ ...common, code: form.code.trim().toUpperCase() }, accessToken, requireCsrf());
    },
    onSuccess: async () => {
      await refresh();
      close();
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The fee head could not be saved.")),
  });
  const statusMutation = useMutation({
    mutationFn: (head: FeeHead) =>
      updateFeeHead(
        head.id,
        { status: head.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The fee head could not be changed.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (head: FeeHead) => deleteFeeHead(head.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(feeMessage(mutationError, "The fee head could not be deleted.")),
  });

  if (headsQuery.isPending) return <LoadingState label="Loading fee heads" />;
  if (headsQuery.isError) {
    return <ErrorState description={feeMessage(headsQuery.error, "Please try again.")} title="Fee heads could not be loaded" />;
  }
  const heads = headsQuery.data.data;
  const codeOk = editing?.mode === "edit" || /^[A-Za-z0-9_]{2,20}$/.test(form.code.trim());
  const ready = codeOk && form.name.trim().length > 0 && /^\d{1,3}$/.test(form.displayOrder.trim());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Monthly heads are billed every month. One-time heads (admission, session, exam fee) are billed when chosen.
        </p>
        {can("fees.create") && !editing ? (
          <Button onClick={() => open({ mode: "create" })} type="button">
            Add fee head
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
          <p className="font-medium">{editing.mode === "edit" ? `Change ${editing.head.name}` : "New fee head"}</p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="fee-head-code" label="Code (cannot change later)">
              <Input
                disabled={editing.mode === "edit"}
                id="fee-head-code"
                maxLength={20}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
                placeholder="TUITION"
                value={form.code}
              />
            </Field>
            <Field id="fee-head-name" label="Name">
              <Input
                id="fee-head-name"
                maxLength={100}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Tuition fee"
                value={form.name}
              />
            </Field>
            <Field id="fee-head-frequency" label="Billed">
              <select
                className={selectClassName}
                id="fee-head-frequency"
                onChange={(event) => setForm({ ...form, frequency: event.target.value as FeeFrequency })}
                value={form.frequency}
              >
                {(Object.keys(frequencyLabels) as FeeFrequency[]).map((value) => (
                  <option key={value} value={value}>
                    {frequencyLabels[value]}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="fee-head-order" label="Order on the list">
              <Input
                id="fee-head-order"
                inputMode="numeric"
                onChange={(event) => setForm({ ...form, displayOrder: event.target.value })}
                value={form.displayOrder}
              />
            </Field>
          </div>
          <Field id="fee-head-description" label="Description (optional)">
            <Input
              id="fee-head-description"
              maxLength={500}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              value={form.description}
            />
          </Field>
          {codeOk ? null : <p className="text-sm text-destructive">The code needs 2–20 letters, digits or underscores.</p>}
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

      {heads.length === 0 ? (
        <EmptyState description="Add the fee heads first, for example Tuition fee and Admission fee." title="No fee heads" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Billed</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Rates</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {heads.map((head) => (
                <tr className={head.status === "ACTIVE" ? undefined : "text-muted-foreground"} key={head.id}>
                  <td className="px-4 py-3">{head.displayOrder}</td>
                  <td className="px-4 py-3 font-mono text-xs">{head.code}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{head.name}</p>
                    {head.description ? <p className="text-xs text-muted-foreground">{head.description}</p> : null}
                  </td>
                  <td className="px-4 py-3">{frequencyLabels[head.frequency]}</td>
                  <td className="px-4 py-3">{head.status === "ACTIVE" ? "Active" : "Inactive"}</td>
                  <td className="px-4 py-3">{head.rateCount}</td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    {can("fees.update") ? (
                      <>
                        <Button onClick={() => open({ mode: "edit", head })} size="sm" type="button" variant="outline">
                          Edit
                        </Button>
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate(head)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {head.status === "ACTIVE" ? "Make inactive" : "Make active"}
                        </Button>
                      </>
                    ) : null}
                    {can("fees.deactivate") && head.rateCount + head.usedCount === 0 ? (
                      <ConfirmActionButton
                        disabled={deleteMutation.isPending}
                        onConfirm={() => deleteMutation.mutate(head)}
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

export { FeeHeadsPanel };
