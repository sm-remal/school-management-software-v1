import { apiClient } from "@/lib/client/api-client";
import type {
  Admission,
  AdmissionInput,
  AdmissionListParams,
  EnrollInput,
  EnrollResult,
} from "../types/admission.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const endpoint = (branchId: string, suffix = ""): string =>
  `/admissions/branches/${branchId}${suffix}`;

const toQueryString = (params: Readonly<Record<string, unknown>>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  return search.toString();
};

const listAdmissions = (branchId: string, params: AdmissionListParams, token: string) =>
  apiClient.get<readonly Admission[]>(`${endpoint(branchId)}?${toQueryString(params)}`, headers(token));

const getAdmission = (branchId: string, admissionId: string, token: string) =>
  apiClient.get<Admission>(endpoint(branchId, `/${admissionId}`), headers(token));

const createAdmission = (branchId: string, input: AdmissionInput, token: string, csrf: string) =>
  apiClient.post<Admission, AdmissionInput>(endpoint(branchId), input, headers(token, csrf));

const updateAdmission = (
  branchId: string,
  admissionId: string,
  input: AdmissionInput,
  token: string,
  csrf: string,
) =>
  apiClient.patch<Admission, AdmissionInput>(
    endpoint(branchId, `/${admissionId}`),
    input,
    headers(token, csrf),
  );

const reviewAdmission = (
  branchId: string,
  admissionId: string,
  action: "approve" | "reject" | "cancel",
  remarks: string | null,
  token: string,
  csrf: string,
) =>
  apiClient.post<Admission, { remarks: string | null }>(
    endpoint(branchId, `/${admissionId}/${action}`),
    { remarks },
    headers(token, csrf),
  );

const enrollAdmission = (
  branchId: string,
  admissionId: string,
  input: EnrollInput,
  token: string,
  csrf: string,
) =>
  apiClient.post<EnrollResult, EnrollInput>(
    endpoint(branchId, `/${admissionId}/enroll`),
    input,
    headers(token, csrf),
  );

const photoPath = (branchId: string, admissionId: string) =>
  endpoint(branchId, `/${admissionId}/photo`);

const getAdmissionPhoto = (branchId: string, admissionId: string, token: string) =>
  apiClient.getBlob(photoPath(branchId, admissionId), headers(token));

const uploadAdmissionPhoto = (
  branchId: string,
  admissionId: string,
  file: File,
  token: string,
  csrf: string,
) => {
  const form = new FormData();
  form.append("photo", file);
  return apiClient.upload<{ photoFileId: string }>(photoPath(branchId, admissionId), form, {
    method: "PUT",
    ...headers(token, csrf),
  });
};

const removeAdmissionPhoto = (branchId: string, admissionId: string, token: string, csrf: string) =>
  apiClient.delete<null>(photoPath(branchId, admissionId), headers(token, csrf));

export {
  getAdmissionPhoto,
  removeAdmissionPhoto,
  uploadAdmissionPhoto,
  createAdmission,
  enrollAdmission,
  getAdmission,
  listAdmissions,
  reviewAdmission,
  toQueryString,
  updateAdmission,
};
