"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { queryKeys } from "@/lib/client/query-keys";
import type { ExamType } from "../types/exam.types";
import { createExamType, listExamTypes, updateExamType } from "./exam-api";
import { Field, messageOf, type PanelSession } from "./exam-shared";

const codePattern = /^[A-Z][A-Z0-9_]{1,29}$/;

const ExamTypePanel = ({ session }: Readonly<{ session: PanelSession }>) => {
  const { branchId, accessToken, requireCsrf, canCreate, canUpdate } = session;
  const queryClient = useQueryClient();
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const typesQuery = useQuery({
    queryKey: queryKeys.exams.types(branchId),
    queryFn: () => listExamTypes(branchId, accessToken),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.exams.types(branchId) });

  const createMutation = useMutation({
    mutationFn: () => createExamType(branchId, { name: name.trim(), code }, accessToken, requireCsrf()),
    onSuccess: async () => {
      await refresh();
      setError(null);
      setIsAdding(false);
      setName("");
      setCode("");
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The exam type could not be added.")),
  });
  const statusMutation = useMutation({
    mutationFn: (type: ExamType) =>
      updateExamType(
        branchId,
        type.id,
        { status: type.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async () => {
      await refresh();
      setError(null);
    },
    onError: (mutationError) => setError(messageOf(mutationError, "The exam type could not be changed.")),
  });

  if (typesQuery.isPending) return <LoadingState label="Loading exam types" />;
  if (typesQuery.isError) {
    return <ErrorState description={messageOf(typesQuery.error, "Please try again.")} title="Exam types could not be loaded" />;
  }
  const types = typesQuery.data.data;
  const valid = name.trim().length > 0 && codePattern.test(code);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Organization-wide types are shared by every branch. A branch can add its own, for example a monthly test.
        </p>
        {canCreate && !isAdding ? (
          <Button onClick={() => setIsAdding(true)} type="button">
            Add exam type
          </Button>
        ) : null}
      </div>

      {error ? <ErrorState description={error} title="Exam type change failed" /> : null}

      {isAdding ? (
        <form
          className="space-y-4 border border-border bg-card p-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) createMutation.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="exam-type-name" label="Name">
              <Input
                id="exam-type-name"
                onChange={(event) => setName(event.target.value)}
                placeholder="Monthly test"
                value={name}
              />
            </Field>
            <Field id="exam-type-code" label="Code">
              <Input
                id="exam-type-code"
                onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))}
                placeholder="MONTHLY_TEST"
                value={code}
              />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">The code uses capital letters, digits and underscores.</p>
          <div className="flex gap-2">
            <Button disabled={!valid || createMutation.isPending} type="submit">
              {createMutation.isPending ? "Saving…" : "Add"}
            </Button>
            <Button onClick={() => setIsAdding(false)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Scope</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {types.map((type) => (
              <tr key={type.id}>
                <td className="px-4 py-3 font-medium">{type.name}</td>
                <td className="px-4 py-3 font-mono text-xs">{type.code}</td>
                <td className="px-4 py-3">{type.isGlobal ? "All branches" : "This branch"}</td>
                <td className="px-4 py-3">{type.status === "ACTIVE" ? "Active" : "Inactive"}</td>
                <td className="px-4 py-3 text-right">
                  {canUpdate && !type.isGlobal ? (
                    <Button
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate(type)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {type.status === "ACTIVE" ? "Deactivate" : "Activate"}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export { ExamTypePanel };
