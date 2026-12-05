import { apiClient } from "@/lib/client/api-client";
import { qrSvg, verifyLink } from "@/features/verification/types/verify-link";
import { ApiError } from "@/lib/shared/api-error";
import {
  type CertificateCheck,
  type CertificateKind,
  type CertificateView,
  certificateHtml,
  type ExamDetails,
} from "../types/certificate.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/certificates/branches/${branchId}`;

const checkCertificateStudent = (branchId: string, studentId: string, token: string) =>
  apiClient.get<CertificateCheck>(`${base(branchId)}/students/${studentId}`, headers(token));

type IssueBody = {
  kind: CertificateKind;
  studentId: string;
  conduct: string;
  purpose: string | null;
  exam: ExamDetails | null;
  // Transcripts: the years to print; null for every published year.
  academicYearIds: readonly string[] | null;
};
const issueCertificate = (branchId: string, body: IssueBody, token: string, csrf: string) =>
  apiClient.post<CertificateView, IssueBody>(`${base(branchId)}/certificates`, body, headers(token, csrf));

const listCertificates = (branchId: string, token: string) =>
  apiClient.get<readonly CertificateView[]>(`${base(branchId)}/certificates`, headers(token));

const cancelCertificate = (branchId: string, issueId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<CertificateView, { reason: string }>(
    `${base(branchId)}/certificates/${issueId}/cancel`,
    { reason },
    headers(token, csrf),
  );

// Opens the print window during the click (so the browser allows it), records
// the print on the server, then writes the certificate into it.
const printCertificate = async (branchId: string, issueId: string, token: string, csrf: string): Promise<boolean> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print the certificate.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing the certificate…</p>");
  try {
    const response = await apiClient.post<CertificateView & Readonly<{ duplicate: boolean }>, Record<string, never>>(
      `${base(branchId)}/certificates/${issueId}/print`,
      {},
      headers(token, csrf),
    );
    const qr = await qrSvg(verifyLink({ code: response.data.snapshot.verificationCode }));
    view.document.open();
    view.document.write(certificateHtml(response.data.snapshot, response.data.duplicate, qr));
    view.document.close();
    view.focus();
    view.print();
    return response.data.duplicate;
  } catch (error) {
    view.close();
    throw error;
  }
};

export { cancelCertificate, checkCertificateStudent, issueCertificate, listCertificates, printCertificate };
