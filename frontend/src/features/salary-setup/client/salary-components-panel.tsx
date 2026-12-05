"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ConfirmActionButton, EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import { BASIC_CODE, kindLabel, type SalaryCalculation, type SalaryComponent } from "../types/salary-setup.types";
import { createComponent, deleteComponent, listComponents, updateComponent } from "./salary-setup-api";
import { Field, type SalaryPanelProps, salaryMessage, selectClassName } from "./salary-setup-shared";

// Salary components (Payroll step 1): basic, house rent, PF and so on. They
// are the same for every branch. BASIC comes with the system.

type Form = {
  code: string;
  name: string;
  isAddition: boolean;
  isProvidentFund: boolean;
  calculation: SalaryCalculation;
  displayOrder: string;
};
const emptyForm: Form = {
  code: "",
  name: "",
  isAddition: true,
  isProvidentFund: false,
  calculation: "FIXED",
  displayOrder: "0",
};

type Editing = Readonly<{ mode: "create" } | { mode: "edit"; component: SalaryComponent }>;

const SalaryComponentsPanel = ({ accessToken, requireCsrf, can }: SalaryPanelProps) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const componentsQuery = useQuery({
    queryKey: queryKeys.salarySetup.components(),
    queryFn: () => listComponents(accessToken),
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
        ? {
            code: next.component.code,
            name: next.component.name,
            isAddition: next.component.isAddition,
            isProvidentFund: next.component.isProvidentFund,
            calculation: next.component.calculation,
            displayOrder: String(next.component.displayOrder),
          }
        : emptyForm,
    );
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const common = {
        name: form.name.trim(),
        isAddition: form.isAddition,
        isProvidentFund: !form.isAddition && form.isProvidentFund,
        calculation: form.calculation,
        displayOrder: Number(form.displayOrder) || 0,
      };
      if (editing?.mode !== "edit") {
        return createComponent({ ...common, code: form.code.trim().toUpperCase() }, accessToken, requireCsrf());
      }
      // Send only what changed: the kind of a used component cannot change.
      const before = editing.component;
      const changes = Object.fromEntries(
        Object.entries(common).filter(([key, value]) => before[key as keyof typeof common] !== value),
      );
      return updateComponent(before.id, Object.keys(changes).length > 0 ? changes : { name: common.name }, accessToken, requireCsrf());
    },
    onSuccess: async () => {
      await refresh();
      close();
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The component could not be saved.")),
  });
  const statusMutation = useMutation({
    mutationFn: (component: SalaryComponent) =>
      updateComponent(
        component.id,
        { status: component.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The component could not be changed.")),
  });
  const deleteMutation = useMutation({
    mutationFn: (component: SalaryComponent) => deleteComponent(component.id, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(salaryMessage(mutationError, "The component could not be deleted.")),
  });

  if (componentsQuery.isPending) return <LoadingState label="Loading salary components" />;
  if (componentsQuery.isError) {
    return (
      <ErrorState
        description={salaryMessage(componentsQuery.error, "Please try again.")}
        title="Salary components could not be loaded"
      />
    );
  }
  const components = componentsQuery.data.data;
  const editingComponent = editing?.mode === "edit" ? editing.component : null;
  const isBasic = editingComponent?.code === BASIC_CODE;
  // A used component keeps its kind; the server refuses the change anyway.
  const kindLocked = isBasic || (editingComponent !== null && editingComponent.valueCount > 0);
  const codeOk = editing?.mode === "edit" || /^[A-Za-z0-9_]{2,20}$/.test(form.code.trim());
  const ready = codeOk && form.name.trim().length > 0 && /^\d{1,3}$/.test(form.displayOrder.trim());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Additions make up the salary (basic, house rent, medical); deductions are taken from it (PF and so on). A
          component is either a fixed amount in taka or a percent of the basic salary.
        </p>
        {can("payroll.create") && !editing ? (
          <Button onClick={() => open({ mode: "create" })} type="button">
            Add component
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
            {editing.mode === "edit" ? `Change ${editing.component.name}` : "New salary component"}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <Field id="salary-component-code" label="Code (cannot change later)">
              <Input
                disabled={editing.mode === "edit"}
                id="salary-component-code"
                maxLength={20}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
                placeholder="HOUSE_RENT"
                value={form.code}
              />
            </Field>
            <Field id="salary-component-name" label="Name">
              <Input
                id="salary-component-name"
                maxLength={100}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="House rent"
                value={form.name}
              />
            </Field>
            <Field id="salary-component-kind" label="Kind">
              <select
                className={selectClassName}
                disabled={kindLocked}
                id="salary-component-kind"
                onChange={(event) => setForm({ ...form, isAddition: event.target.value === "ADDITION" })}
                value={form.isAddition ? "ADDITION" : "DEDUCTION"}
              >
                <option value="ADDITION">Addition (part of the salary)</option>
                <option value="DEDUCTION">Deduction (taken from the salary)</option>
              </select>
            </Field>
            <Field id="salary-component-calculation" label="Value">
              <select
                className={selectClassName}
                disabled={kindLocked}
                id="salary-component-calculation"
                onChange={(event) => setForm({ ...form, calculation: event.target.value as SalaryCalculation })}
                value={form.calculation}
              >
                <option value="FIXED">Fixed amount in taka</option>
                <option value="PERCENT_OF_BASIC">Percent of the basic salary</option>
              </select>
            </Field>
            <Field id="salary-component-order" label="Order on the list">
              <Input
                id="salary-component-order"
                inputMode="numeric"
                onChange={(event) => setForm({ ...form, displayOrder: event.target.value })}
                value={form.displayOrder}
              />
            </Field>
            {form.isAddition ? null : (
              <label className="flex items-center gap-2 self-end pb-2 text-sm" htmlFor="salary-component-pf">
                <input
                  checked={form.isProvidentFund}
                  disabled={isBasic}
                  id="salary-component-pf"
                  onChange={(event) => setForm({ ...form, isProvidentFund: event.target.checked })}
                  type="checkbox"
                />
                This is the provident fund (PF)
              </label>
            )}
          </div>
          {kindLocked ? (
            <p className="text-sm text-muted-foreground">
              {isBasic
                ? "The basic salary always stays a fixed addition. Only its name and order can change."
                : "Pay scales already have values for this component, so its kind and value type cannot change."}
            </p>
          ) : null}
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

      {components.length === 0 ? (
        <EmptyState description="Add the salary components, for example House rent and Provident fund." title="No components" />
      ) : (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Kind</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Values</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {components.map((component) => {
                const basic = component.code === BASIC_CODE;
                return (
                  <tr className={component.status === "ACTIVE" ? undefined : "text-muted-foreground"} key={component.id}>
                    <td className="px-4 py-3">{component.displayOrder}</td>
                    <td className="px-4 py-3 font-mono text-xs">{component.code}</td>
                    <td className="px-4 py-3 font-medium">{component.name}</td>
                    <td className="px-4 py-3">{kindLabel(component)}</td>
                    <td className="px-4 py-3">{component.status === "ACTIVE" ? "Active" : "Inactive"}</td>
                    <td className="px-4 py-3">{component.valueCount}</td>
                    <td className="space-x-2 whitespace-nowrap px-4 py-3 text-right">
                      {can("payroll.update") ? (
                        <>
                          <Button
                            onClick={() => open({ mode: "edit", component })}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Edit
                          </Button>
                          {basic ? null : (
                            <Button
                              disabled={statusMutation.isPending}
                              onClick={() => statusMutation.mutate(component)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {component.status === "ACTIVE" ? "Make inactive" : "Make active"}
                            </Button>
                          )}
                        </>
                      ) : null}
                      {can("payroll.deactivate") && !basic && component.valueCount + component.payrollCount === 0 ? (
                        <ConfirmActionButton
                          disabled={deleteMutation.isPending}
                          onConfirm={() => deleteMutation.mutate(component)}
                          size="sm"
                          type="button"
                          variant="destructive"
                        >
                          Delete
                        </ConfirmActionButton>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export { SalaryComponentsPanel };
