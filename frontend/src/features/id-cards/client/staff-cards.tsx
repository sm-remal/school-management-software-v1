"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { ReasonForm, type TransferPanelProps, transferMessage } from "@/features/transfers/client/transfer-shared";
import { queryKeys } from "@/lib/client/query-keys";
import type { EmployeeCardRow } from "../types/id-card.types";
import { listEmployeeCards, printIdCards, replaceCard } from "./id-card-api";
import { CardStatus, PhotoFlag, PrintBar, useSelection } from "./id-card-shared";

// Staff ID cards for the active employees of the branch. Photos are added on
// the Employees page.

const StaffCards = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const [search, setSearch] = useState("");
  const [replacing, setReplacing] = useState<EmployeeCardRow | null>(null);
  const [replaced, setReplaced] = useState<Readonly<{ employeeId: string; cardNo: string }> | null>(null);
  const { selected, toggle, setAll, clear } = useSelection();
  const canPrint = can("employees.update");

  const listQuery = useQuery({
    queryKey: queryKeys.idCards.employees(branchId),
    queryFn: () => listEmployeeCards(branchId, accessToken),
  });
  const text = search.trim().toLowerCase();
  const employees = (listQuery.data?.data ?? []).filter(
    (row) =>
      !text ||
      [row.fullName, row.employeeNo, row.designationName ?? "", row.departmentName ?? ""].some((value) =>
        value.toLowerCase().includes(text),
      ),
  );

  const printMutation = useMutation({
    mutationFn: (ids: readonly string[]) =>
      printIdCards(branchId, { holder: "EMPLOYEE", ids }, accessToken, requireCsrf()),
    onSuccess: async (cards) => {
      clear();
      setReplaced(null);
      await onChanged(`${cards.length} card(s) sent to the printer.`);
    },
    onError: (error) => onError(transferMessage(error, "The ID cards could not be printed.")),
  });
  const replaceMutation = useMutation({
    mutationFn: (input: { row: EmployeeCardRow; reason: string }) =>
      replaceCard(branchId, "EMPLOYEE", input.row.card?.id ?? "", input.reason, accessToken, requireCsrf()),
    onSuccess: async (response, input) => {
      setReplacing(null);
      setReplaced({ employeeId: input.row.employeeId, cardNo: response.data.cardNo });
      await onChanged("");
    },
    onError: (error) => onError(transferMessage(error, "The card could not be replaced.")),
  });

  const shownIds = employees.map((row) => row.employeeId);
  const chosen = shownIds.filter((id) => selected.has(id));
  const missingPhotos = employees.filter((row) => selected.has(row.employeeId) && !row.hasPhoto).length;

  return (
    <div className="space-y-4">
      <div className="max-w-sm">
        <Field id="id-card-staff-search" label="Search">
          <Input
            id="id-card-staff-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, number, designation or department"
            value={search}
          />
        </Field>
      </div>
      <p className="text-sm text-muted-foreground">
        Staff cards have no expiry date. Add missing photos on the Employees page.
      </p>
      {replaced ? (
        <div className="flex flex-wrap items-center gap-3 border border-border bg-card p-3 text-sm">
          <span>
            Duplicate card <b>{replaced.cardNo}</b> is ready.
          </span>
          <Button
            disabled={printMutation.isPending}
            onClick={() => printMutation.mutate([replaced.employeeId])}
            size="sm"
            type="button"
          >
            Print now
          </Button>
        </div>
      ) : null}
      {replacing ? (
        <ReasonForm
          busy={replaceMutation.isPending}
          confirm="Replace card"
          hint="For a lost or damaged card. The old number stops being valid and a duplicate gets a new number."
          onBack={() => setReplacing(null)}
          onConfirm={(reason) => replaceMutation.mutate({ row: replacing, reason })}
          title={`Replace ${replacing.card?.cardNo ?? ""} (${replacing.fullName})`}
        />
      ) : null}
      {listQuery.isPending ? <LoadingState label="Loading staff" /> : null}
      {listQuery.isError ? (
        <ErrorState description={transferMessage(listQuery.error, "Please try again.")} title="Staff could not be loaded" />
      ) : null}
      {listQuery.data && employees.length === 0 ? (
        <EmptyState description="No active staff match." title="No staff" />
      ) : null}
      {employees.length > 0 ? (
        <>
          <PrintBar
            busy={printMutation.isPending}
            canPrint={canPrint}
            count={chosen.length}
            missingPhotos={missingPhotos}
            onPrint={() => printMutation.mutate(chosen)}
            total={employees.length}
          />
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      aria-label="Select all"
                      checked={chosen.length === employees.length}
                      onChange={(event) => setAll(shownIds, event.target.checked)}
                      type="checkbox"
                    />
                  </th>
                  <th className="px-3 py-2">Staff member</th>
                  <th className="px-3 py-2">Designation</th>
                  <th className="px-3 py-2">Photo</th>
                  <th className="px-3 py-2">Card</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employees.map((row) => (
                  <tr key={row.employeeId}>
                    <td className="px-3 py-2">
                      <input
                        aria-label={`Select ${row.fullName}`}
                        checked={selected.has(row.employeeId)}
                        onChange={() => toggle(row.employeeId)}
                        type="checkbox"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {row.fullName}
                      <span className="block text-xs text-muted-foreground">{row.employeeNo}</span>
                    </td>
                    <td className="px-3 py-2">
                      {row.designationName ?? "—"}
                      {row.departmentName ? (
                        <span className="block text-xs text-muted-foreground">{row.departmentName}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <PhotoFlag hasPhoto={row.hasPhoto} />
                    </td>
                    <td className="px-3 py-2">
                      <CardStatus card={row.card} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {row.card && canPrint && !replacing ? (
                        <Button onClick={() => setReplacing(row)} size="sm" type="button" variant="outline">
                          Replace
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};

export { StaffCards };
