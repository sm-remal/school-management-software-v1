"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import type { PayScale } from "../types/salary-setup.types";
import { PayScaleDetail } from "./pay-scale-detail";
import { createPayScale, deletePayScale, listPayScales, updatePayScale } from "./salary-setup-api";
import { Field, type SalaryPanelProps, salaryMessage } from "./salary-setup-shared";

// Pay scales (Payroll step 1), for example "Assistant teacher". Each has a
// value for each component, from a date. Employees get a pay scale in step 2.

type Form = { name: string; description: string };
const emptyForm: Form = { name: "", description: "" };

type Editing = Readonly<{ mode: "create" } | { mode: "edit"; payScale: PayScale }>;

const PayScalesPanel = (props: SalaryPanelProps) => {
  const { accessToken, requireCsrf, can } = props;
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scalesQuery = useQuery({
    queryKey: queryKeys.salarySetup.payScales(),
    queryFn: () => listPayScales(accessToken),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.salarySetup.all() });

  const close = () => {
    setEditing(null);
    setError(null);
  };
  const open = (next: Editing) => {
    setError(null);
    setEditing(next);
    setForm(
      next.mode === "edit"
        ? { name: next.payScale.name, description: next.payScale.description ?? "" }
        : emptyForm,
    );
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const input = { name: form.name.trim(), description: form.description.trim() || null };
      return editing?.mode === "edit"
        ? updatePayScale(editing.payScale.id, input, accessToken, requireCsrf())
        : createPayScale(input, accessToken, requireCsrf());
    },
    onSuccess: async (response) => {
      await refresh();
      close();
      setOpenId(response.data.id);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The pay scale could not be saved.")),
  });
  const statusMutation = useMutation({
    mutationFn: (payScale: PayScale) =>
      updatePayScale(
        payScale.id,
        { status: payScale.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The pay scale could not be changed.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (payScale: PayScale) => deletePayScale(payScale.id, accessToken, requireCsrf()),
    onSuccess: async (_response, payScale) => {
      if (openId === payScale.id) setOpenId(null);
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The pay scale could not be deleted.")),
  });

  if (scalesQuery.isPending) return <LoadingState label="Loading pay scales" />;
  if (scalesQuery.isError) {
    return (
      <ErrorState description={salaryMessage(scalesQuery.error, "Please try again.")} title="Pay scales could not be loaded" />
    );
  }
  const payScales = scalesQuery.data.data;
  const ready = form.name.trim().length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          A pay scale is the salary of a post, for example Assistant teacher or Office assistant. Open one to set its
          values from a date; earlier values stay in its history.
        </p>
        {can("payroll.create") && !editing ? (
          <Button onClick={() => open({ mode: "create" })} type="button">
            Add pay scale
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
          <p className="font-medium">{editing.mode === "edit" ? `Change ${editing.payScale.name}` : "New pay scale"}</p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="pay-scale-name" label="Name">
              <Input
                id="pay-scale-name"
                maxLength={100}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Assistant teacher"
                value={form.name}
              />
            </Field>
            <Field id="pay-scale-description" label="Description (optional)">
              <Input
                id="pay-scale-description"
                maxLength={500}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                value={form.description}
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

      {payScales.length === 0 ? (
        <EmptyState description="Add a pay scale, for example Assistant teacher." title="No pay scales" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Values</th>
                <th className="px-4 py-3">Employees</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payScales.map((payScale) => (
                <tr className={payScale.status === "ACTIVE" ? undefined : "text-muted-foreground"} key={payScale.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium">{payScale.name}</p>
                    {payScale.description ? (
                      <p className="text-xs text-muted-foreground">{payScale.description}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{payScale.status === "ACTIVE" ? "Active" : "Inactive"}</td>
                  <td className="px-4 py-3">{payScale.valueCount}</td>
                  <td className="px-4 py-3">{payScale.assignmentCount}</td>
                  <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                    <Button
                      onClick={() => setOpenId(openId === payScale.id ? null : payScale.id)}
                      size="sm"
                      type="button"
                      variant={openId === payScale.id ? "default" : "outline"}
                    >
                      {openId === payScale.id ? "Opened" : "Open"}
                    </Button>
                    {can("payroll.update") ? (
                      <>
                        <Button onClick={() => open({ mode: "edit", payScale })} size="sm" type="button" variant="outline">
                          Rename
                        </Button>
                        <Button
                          disabled={statusMutation.isPending}
                          onClick={() => statusMutation.mutate(payScale)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {payScale.status === "ACTIVE" ? "Make inactive" : "Make active"}
                        </Button>
                      </>
                    ) : null}
                    {can("payroll.deactivate") && payScale.assignmentCount === 0 ? (
                      <ConfirmActionButton
                        disabled={deleteMutation.isPending}
                        onConfirm={() => deleteMutation.mutate(payScale)}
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

      {openId && payScales.some((entry) => entry.id === openId) ? (
        <PayScaleDetail {...props} key={openId} onClose={() => setOpenId(null)} structureId={openId} />
      ) : null}
    </div>
  );
};

export { PayScalesPanel };
