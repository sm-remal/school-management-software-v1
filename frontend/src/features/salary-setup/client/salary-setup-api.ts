import { apiClient } from "@/lib/client/api-client";
import type {
  ComponentChanges,
  ComponentInput,
  PayScale,
  PayScaleChanges,
  PayScaleDetail,
  PayScaleInput,
  SalaryComponent,
  ValueEntry,
} from "../types/salary-setup.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const listComponents = (token: string) =>
  apiClient.get<readonly SalaryComponent[]>("/salary-setup/components", headers(token));
const createComponent = (input: ComponentInput, token: string, csrf: string) =>
  apiClient.post<SalaryComponent, ComponentInput>("/salary-setup/components", input, headers(token, csrf));
const updateComponent = (componentId: string, input: ComponentChanges, token: string, csrf: string) =>
  apiClient.patch<SalaryComponent, ComponentChanges>(
    `/salary-setup/components/${componentId}`,
    input,
    headers(token, csrf),
  );
const deleteComponent = (componentId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/salary-setup/components/${componentId}`, headers(token, csrf));

const listPayScales = (token: string) =>
  apiClient.get<readonly PayScale[]>("/salary-setup/pay-scales", headers(token));
const createPayScale = (input: PayScaleInput, token: string, csrf: string) =>
  apiClient.post<PayScale, PayScaleInput>("/salary-setup/pay-scales", input, headers(token, csrf));
const updatePayScale = (structureId: string, input: PayScaleChanges, token: string, csrf: string) =>
  apiClient.patch<PayScale, PayScaleChanges>(`/salary-setup/pay-scales/${structureId}`, input, headers(token, csrf));
const deletePayScale = (structureId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/salary-setup/pay-scales/${structureId}`, headers(token, csrf));
const getPayScale = (structureId: string, date: string, token: string) =>
  apiClient.get<PayScaleDetail>(
    `/salary-setup/pay-scales/${structureId}?date=${encodeURIComponent(date)}`,
    headers(token),
  );
const setPayScaleValues = (
  structureId: string,
  effectiveFrom: string,
  values: readonly ValueEntry[],
  token: string,
  csrf: string,
) =>
  apiClient.put<
    Readonly<{ saved: number; skipped: number; detail: PayScaleDetail }>,
    { effectiveFrom: string; values: readonly ValueEntry[] }
  >(`/salary-setup/pay-scales/${structureId}/values`, { effectiveFrom, values }, headers(token, csrf));
const deleteSalaryValue = (valueId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`/salary-setup/values/${valueId}`, headers(token, csrf));

export {
  createComponent,
  createPayScale,
  deleteComponent,
  deletePayScale,
  deleteSalaryValue,
  getPayScale,
  listComponents,
  listPayScales,
  setPayScaleValues,
  updateComponent,
  updatePayScale,
};
