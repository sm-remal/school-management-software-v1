"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type CertificateView, kindLabels } from "../types/transfer.types";
import { cancelCertificate, listCertificates, printTc } from "./transfer-api";
import { ReasonForm, type TransferPanelProps, transferMessage } from "./transfer-shared";

// Every TC this branch issued: print (a later print is a duplicate copy) and
// cancel a wrong leaving TC (a transfer's TC goes with its transfer).

const CertificateList = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const [search, setSearch] = useState("");
  const [cancelling, setCancelling] = useState<CertificateView | null>(null);
  const listQuery = useQuery({
    queryKey: queryKeys.transfers.certificates(branchId),
    queryFn: () => listCertificates(branchId, accessToken),
  });
  const printMutation = useMutation({
    mutationFn: (issueId: string) => printTc(branchId, issueId, accessToken, requireCsrf()),
    onSuccess: async () => onChanged(""),
    onError: (error) => onError(transferMessage(error, "The TC could not be printed.")),
  });
  const cancelMutation = useMutation({
    mutationFn: (input: { issueId: string; reason: string }) =>
      cancelCertificate(branchId, input.issueId, input.reason, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setCancelling(null);
      await onChanged(`TC ${response.data.documentNo} cancelled; ${response.data.student.fullName} is an active student again.`);
    },
    onError: (error) => onError(transferMessage(error, "The TC could not be cancelled.")),
  });

  const text = search.trim().toLowerCase();
  const certificates = (listQuery.data?.data ?? []).filter(
    (entry) =>
      !text ||
      [entry.documentNo, entry.student.studentNumber, entry.student.fullName].some((value) => value.toLowerCase().includes(text)),
  );

  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <Field id="tc-list-search" label="Search">
          <Input
            id="tc-list-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="TC no., student ID or name"
            value={search}
          />
        </Field>
      </div>
      {cancelling ? (
        <ReasonForm
          busy={cancelMutation.isPending}
          confirm="Cancel TC"
          hint="The student becomes active again in their class. Use this only for a TC issued by mistake."
          onBack={() => setCancelling(null)}
          onConfirm={(reason) => cancelMutation.mutate({ issueId: cancelling.id, reason })}
          title={`Cancel ${cancelling.documentNo} (${cancelling.student.fullName})`}
        />
      ) : null}
      {listQuery.isPending ? <LoadingState label="Loading TCs" /> : null}
      {listQuery.isError ? (
        <ErrorState description={transferMessage(listQuery.error, "Please try again.")} title="TCs could not be loaded" />
      ) : null}
      {listQuery.data && certificates.length === 0 ? <EmptyState description="No TC matches." title="No TCs" /> : null}
      {certificates.length > 0 ? (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">TC no.</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Issued</th>
                <th className="px-3 py-2">Printed</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {certificates.map((entry) => (
                <tr className={entry.cancelled ? "text-muted-foreground" : undefined} key={entry.id}>
                  <td className="px-3 py-2 font-medium">{entry.documentNo}</td>
                  <td className="px-3 py-2">
                    {entry.student.fullName}
                    <span className="block text-xs text-muted-foreground">{entry.student.studentNumber}</span>
                  </td>
                  <td className="px-3 py-2">
                    {kindLabels[entry.kind]}
                    {entry.snapshot.toBranchName ? ` (${entry.snapshot.toBranchName})` : ""}
                  </td>
                  <td className="px-3 py-2">
                    {entry.issueDate}
                    {entry.issuerName ? <span className="block text-xs text-muted-foreground">by {entry.issuerName}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    {entry.cancelled ? `Cancelled: ${entry.cancelled.reason}` : entry.printCount === 0 ? "Not yet" : `${entry.printCount} time(s)`}
                  </td>
                  <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                    {entry.cancelled ? null : (
                      <Button
                        disabled={printMutation.isPending}
                        onClick={() => printMutation.mutate(entry.id)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {entry.printCount === 0 ? "Print" : "Print duplicate"}
                      </Button>
                    )}
                    {!entry.cancelled && entry.kind === "LEAVING" && can("students.approve") && !cancelling ? (
                      <Button onClick={() => setCancelling(entry)} size="sm" type="button" variant="outline">
                        Cancel
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};

export { CertificateList };
