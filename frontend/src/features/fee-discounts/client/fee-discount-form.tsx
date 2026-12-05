"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listFeeHeads } from "@/features/fees/client/fee-api";
import { Field, feeMessage, selectClassName } from "@/features/fees/client/fee-shared";
import { queryKeys } from "@/lib/client/query-keys";
import {
  type DiscountKind,
  type DiscountStudent,
  type DiscountType,
  type FormText,
  formProblem,
  kindLabels,
} from "../types/fee-discount.types";
import { createDiscount, searchStudents } from "./fee-discount-api";
import { FeePreview } from "./fee-preview";

const dhakaToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

type FormProps = Readonly<{
  accessToken: string;
  branchId: string;
  requireCsrf: () => string;
  onDone: (message: string) => void;
  onCancel: () => void;
}>;

// A new discount request: find the student, then the head, kind, amount,
// dates and reason. It waits for the branch admin's approval.
const FeeDiscountForm = ({ accessToken, branchId, requireCsrf, onDone, onCancel }: FormProps) => {
  const [search, setSearch] = useState("");
  const [student, setStudent] = useState<DiscountStudent | null>(null);
  const [headId, setHeadId] = useState<string>("");
  const [kind, setKind] = useState<DiscountKind>("DISCOUNT");
  const [type, setType] = useState<DiscountType>("PERCENTAGE");
  const [form, setForm] = useState<FormText>({ value: "", validFrom: dhakaToday(), validTo: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const term = search.trim();

  const studentsQuery = useQuery({
    enabled: student === null && term.length >= 2,
    queryKey: queryKeys.feeDiscounts.students(branchId, term),
    queryFn: () => searchStudents(branchId, term, accessToken),
  });
  const headsQuery = useQuery({ queryKey: queryKeys.fees.heads(), queryFn: () => listFeeHeads(accessToken) });
  const heads = (headsQuery.data?.data ?? []).filter((head) => head.status === "ACTIVE");

  const saveMutation = useMutation({
    mutationFn: () =>
      createDiscount(
        branchId,
        {
          studentId: student?.id ?? "",
          feeCategoryId: headId || null,
          kind,
          type,
          value: Number(form.value),
          validFrom: form.validFrom,
          validTo: form.validTo || null,
          reason: form.reason.trim(),
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: (response) =>
      onDone(`Discount for ${response.data.student.name} sent for approval.`),
    onError: (mutationError) => setError(feeMessage(mutationError, "The discount could not be saved.")),
  });

  const problem = student ? formProblem(type, headId || null, form) : "Choose the student.";

  return (
    <form
      className="space-y-4 border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem) saveMutation.mutate();
      }}
    >
      <p className="font-medium">New discount or scholarship</p>

      {student ? (
        <div className="space-y-2">
          <FeePreview accessToken={accessToken} branchId={branchId} studentId={student.id} />
          <Button onClick={() => setStudent(null)} size="sm" type="button" variant="outline">
            Choose another student
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Field id="discount-student" label="Student (name, student ID or admission number)">
            <Input
              id="discount-student"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Type at least 2 letters"
              value={search}
            />
          </Field>
          {studentsQuery.data ? (
            studentsQuery.data.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active student found.</p>
            ) : (
              <ul className="divide-y divide-border border border-border">
                {studentsQuery.data.data.map((entry) => (
                  <li key={entry.id}>
                    <button
                      className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => setStudent(entry)}
                      type="button"
                    >
                      <span className="font-medium">{entry.name}</span> ({entry.studentNumber})
                      <span className="text-muted-foreground">
                        {entry.className ? ` — ${entry.className}${entry.rollNumber ? `, roll ${entry.rollNumber}` : ""}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Field id="discount-head" label="Fee head">
          <select
            className={selectClassName}
            id="discount-head"
            onChange={(event) => setHeadId(event.target.value)}
            value={headId}
          >
            <option value="">All fee heads</option>
            {heads.map((head) => (
              <option key={head.id} value={head.id}>
                {head.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="discount-kind" label="Kind">
          <select
            className={selectClassName}
            id="discount-kind"
            onChange={(event) => setKind(event.target.value as DiscountKind)}
            value={kind}
          >
            {(Object.keys(kindLabels) as DiscountKind[]).map((value) => (
              <option key={value} value={value}>
                {kindLabels[value]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="discount-type" label="Discount as">
          <select
            className={selectClassName}
            id="discount-type"
            onChange={(event) => setType(event.target.value as DiscountType)}
            value={type}
          >
            <option value="PERCENTAGE">Percentage of the fee</option>
            <option value="FIXED_AMOUNT">Fixed taka off each month (one head)</option>
          </select>
        </Field>
        <Field id="discount-value" label={type === "PERCENTAGE" ? "Percent (100 = free)" : "Taka off each month"}>
          <Input
            id="discount-value"
            inputMode="decimal"
            onChange={(event) => setForm({ ...form, value: event.target.value })}
            value={form.value}
          />
        </Field>
        <Field id="discount-from" label="From">
          <Input
            id="discount-from"
            onChange={(event) => setForm({ ...form, validFrom: event.target.value })}
            type="date"
            value={form.validFrom}
          />
        </Field>
        <Field id="discount-to" label="To (empty = no end)">
          <Input
            id="discount-to"
            onChange={(event) => setForm({ ...form, validTo: event.target.value })}
            type="date"
            value={form.validTo}
          />
        </Field>
      </div>
      <Field id="discount-reason" label="Reason (kept on record)">
        <Input
          id="discount-reason"
          maxLength={500}
          onChange={(event) => setForm({ ...form, reason: event.target.value })}
          value={form.reason}
        />
      </Field>
      {problem && student ? <p className="text-sm text-destructive">{problem}</p> : null}
      {error ? <ErrorState description={error} title="Not saved" /> : null}
      <div className="flex gap-2">
        <Button disabled={problem !== null || saveMutation.isPending} type="submit">
          Send for approval
        </Button>
        <Button onClick={onCancel} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

export { FeeDiscountForm };
