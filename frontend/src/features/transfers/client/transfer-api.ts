import { apiClient } from "@/lib/client/api-client";
import { qrSvg, verifyLink } from "@/features/verification/types/verify-link";
import { ApiError } from "@/lib/shared/api-error";
import { type CertificateView, type StudentCheck, type TransferView, tcHtml } from "../types/transfer.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/transfers/branches/${branchId}`;

const checkStudent = (branchId: string, studentId: string, token: string) =>
  apiClient.get<StudentCheck>(`${base(branchId)}/students/${studentId}`, headers(token));

type LeavingBody = {
  studentId: string;
  leavingDate: string;
  reason: string;
  conduct: string;
  duesWaiverReason: string | null;
};
const issueLeavingTc = (branchId: string, body: LeavingBody, token: string, csrf: string) =>
  apiClient.post<CertificateView, LeavingBody>(`${base(branchId)}/leaving`, body, headers(token, csrf));

const listTransfers = (branchId: string, direction: "out" | "in", token: string) =>
  apiClient.get<readonly TransferView[]>(`${base(branchId)}/transfers?direction=${direction}`, headers(token));

type RequestBody = { studentId: string; toBranchId: string; effectiveDate: string; reason: string };
const requestTransfer = (branchId: string, body: RequestBody, token: string, csrf: string) =>
  apiClient.post<TransferView, RequestBody>(`${base(branchId)}/transfers`, body, headers(token, csrf));

type ApproveBody = { conduct: string; duesWaiverReason: string | null };
const approveTransfer = (branchId: string, transferId: string, body: ApproveBody, token: string, csrf: string) =>
  apiClient.post<TransferView, ApproveBody>(`${base(branchId)}/transfers/${transferId}/approve`, body, headers(token, csrf));

const closeTransfer = (
  action: "cancel" | "reject",
  branchId: string,
  transferId: string,
  reason: string,
  token: string,
  csrf: string,
) =>
  apiClient.post<TransferView, { reason: string }>(
    `${base(branchId)}/transfers/${transferId}/${action}`,
    { reason },
    headers(token, csrf),
  );

type AcceptBody = { academicYearId: string; classId: string; sectionId: string | null; rollNumber: string | null };
const acceptTransfer = (branchId: string, transferId: string, body: AcceptBody, token: string, csrf: string) =>
  apiClient.post<TransferView, AcceptBody>(`${base(branchId)}/transfers/${transferId}/accept`, body, headers(token, csrf));

const listCertificates = (branchId: string, token: string) =>
  apiClient.get<readonly CertificateView[]>(`${base(branchId)}/certificates`, headers(token));

const printCertificate = (branchId: string, issueId: string, token: string, csrf: string) =>
  apiClient.post<CertificateView & Readonly<{ duplicate: boolean }>, Record<string, never>>(
    `${base(branchId)}/certificates/${issueId}/print`,
    {},
    headers(token, csrf),
  );

const cancelCertificate = (branchId: string, issueId: string, reason: string, token: string, csrf: string) =>
  apiClient.post<CertificateView, { reason: string }>(
    `${base(branchId)}/certificates/${issueId}/cancel`,
    { reason },
    headers(token, csrf),
  );

// Opens the print window during the click (so the browser allows it), records
// the print on the server, then writes the TC into it. A later print says
// "Duplicate copy".
const printTc = async (branchId: string, issueId: string, token: string, csrf: string): Promise<boolean> => {
  const view = window.open("", "_blank");
  if (!view) {
    throw new ApiError("Allow pop-ups for this site to print the TC.", { status: 400, code: "POPUP_BLOCKED" });
  }
  view.document.write("<p style='font-family: Arial, sans-serif'>Preparing the TC…</p>");
  try {
    const response = await printCertificate(branchId, issueId, token, csrf);
    const { snapshot } = response.data;
    const qr = await qrSvg(verifyLink({ number: snapshot.documentNo, id: snapshot.studentNumber }));
    view.document.open();
    view.document.write(tcHtml(snapshot, response.data.duplicate, qr));
    view.document.close();
    view.focus();
    view.print();
    return response.data.duplicate;
  } catch (error) {
    view.close();
    throw error;
  }
};

export {
  acceptTransfer,
  printTc,
  approveTransfer,
  cancelCertificate,
  checkStudent,
  closeTransfer,
  issueLeavingTc,
  listCertificates,
  listTransfers,
  printCertificate,
  requestTransfer,
};
