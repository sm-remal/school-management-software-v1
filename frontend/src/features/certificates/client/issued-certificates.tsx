"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { ReasonForm, type TransferPanelProps, transferMessage } from "@/features/transfers/client/transfer-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type CertificateKind, type CertificateView, kindLabels } from "../types/certificate.types";
import { cancelCertificate, listCertificates, printCertificate } from "./certificate-api";

// Every testimonial and studentship certificate this branch issued: search,
// print (a later print is a duplicate copy) and cancel a wrong one.

const IssuedCertificates = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<CertificateKind | "">("");
  const [cancelling, setCancelling] = useState<CertificateView | null>(null);
  const listQuery = useQuery({
    queryKey: queryKeys.certificates.list(branchId),
    queryFn: () => listCertificates(branchId, accessToken),
  });
  const printMutation = useMutation({
    mutationFn: (issueId: string) => printCertificate(branchId, issueId, accessToken, requireCsrf()),
    onSuccess: async () => onChanged(""),
    onError: (error) => onError(transferMessage(error, "The certificate could not be printed.")),
  });
  const cancelMutation = useMutation({
    mutationFn: (input: { issueId: string; reason: string }) =>
      cancelCertificate(branchId, input.issueId, input.reason, accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setCancelling(null);
      await onChanged(`${response.data.documentNo} cancelled.`);
    },
    onError: (error) => onError(transferMessage(error, "The certificate could not be cancelled.")),
  });

  const text = search.trim().toLowerCase();
  const certificates = (listQuery.data?.data ?? []).filter(
    (entry) =>
      (!kind || entry.kind === kind) &&
      (!text ||
        [entry.documentNo, entry.snapshot.verificationCode, entry.student.studentNumber, entry.student.fullName].some((value) =>
          value.toLowerCase().includes(text),
        )),
  );

  return (
    <div className="space-y-4">
      <div className="grid max-w-2xl gap-4 md:grid-cols-2">
        <Field id="certificate-list-search" label="Search">
          <Input
            id="certificate-list-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Number, verification code, student ID or name"
            value={search}
          />
        </Field>
        <Field id="certificate-list-kind" label="Kind">
          <select
            className={selectClassName}
            id="certificate-list-kind"
            onChange={(event) => setKind(event.target.value as CertificateKind | "")}
            value={kind}
          >
            <option value="">All</option>
            <option value="STUDENTSHIP">{kindLabels.STUDENTSHIP}</option>
            <option value="TESTIMONIAL">{kindLabels.TESTIMONIAL}</option>
            <option value="TRANSCRIPT">{kindLabels.TRANSCRIPT}</option>
          </select>
        </Field>
      </div>
      {cancelling ? (
        <ReasonForm
          busy={cancelMutation.isPending}
          confirm="Cancel certificate"
          hint="Use this for a certificate issued by mistake. It can no longer be printed; issue a new one if needed."
          onBack={() => setCancelling(null)}
          onConfirm={(reason) => cancelMutation.mutate({ issueId: cancelling.id, reason })}
          title={`Cancel ${cancelling.documentNo} (${cancelling.student.fullName})`}
        />
      ) : null}
      {listQuery.isPending ? <LoadingState label="Loading certificates" /> : null}
      {listQuery.isError ? (
        <ErrorState description={transferMessage(listQuery.error, "Please try again.")} title="Certificates could not be loaded" />
      ) : null}
      {listQuery.data && certificates.length === 0 ? (
        <EmptyState description="Issue one from the Issue certificate tab." title="No certificates" />
      ) : null}
      {certificates.length > 0 ? (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Number</th>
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
                  <td className="px-3 py-2">
                    <span className="font-medium">{entry.documentNo}</span>
                    <span className="block text-xs text-muted-foreground">Code {entry.snapshot.verificationCode}</span>
                  </td>
                  <td className="px-3 py-2">
                    {entry.student.fullName}
                    <span className="block text-xs text-muted-foreground">{entry.student.studentNumber}</span>
                  </td>
                  <td className="px-3 py-2">
                    {kindLabels[entry.kind]}
                    {entry.snapshot.purpose ? (
                      <span className="block text-xs text-muted-foreground">For {entry.snapshot.purpose}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    {entry.issueDate}
                    {entry.issuerName ? <span className="block text-xs text-muted-foreground">by {entry.issuerName}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    {entry.cancelled
                      ? `Cancelled: ${entry.cancelled.reason}`
                      : entry.printCount === 0
                        ? "Not yet"
                        : `${entry.printCount} time(s)`}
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
                    {!entry.cancelled && can("students.approve") && !cancelling ? (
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

export { IssuedCertificates };
