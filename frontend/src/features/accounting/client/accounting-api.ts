import { apiClient } from "@/lib/client/api-client";
import type {
  AccountChanges,
  CarryForwardPreview,
  AccountInput,
  AccountRow,
  FiscalYear,
  FiscalYearChanges,
  FiscalYearInput,
  OpeningBalances,
  OpeningEntry,
} from "../types/accounting.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/accounting/branches/${branchId}`;

const listAccounts = (branchId: string, token: string) =>
  apiClient.get<readonly AccountRow[]>(`${base(branchId)}/accounts`, headers(token));
const createAccount = (branchId: string, input: AccountInput, token: string, csrf: string) =>
  apiClient.post<AccountRow, AccountInput>(`${base(branchId)}/accounts`, input, headers(token, csrf));
const loadStandardChart = (branchId: string, token: string, csrf: string) =>
  apiClient.post<Readonly<{ created: number; accounts: readonly AccountRow[] }>, Record<string, never>>(
    `${base(branchId)}/accounts/standard`,
    {},
    headers(token, csrf),
  );
const updateAccount = (branchId: string, accountId: string, input: AccountChanges, token: string, csrf: string) =>
  apiClient.patch<AccountRow, AccountChanges>(`${base(branchId)}/accounts/${accountId}`, input, headers(token, csrf));
const setAccountStatus = (branchId: string, accountId: string, isActive: boolean, token: string, csrf: string) =>
  apiClient.post<AccountRow, { isActive: boolean }>(
    `${base(branchId)}/accounts/${accountId}/status`,
    { isActive },
    headers(token, csrf),
  );
const deleteAccount = (branchId: string, accountId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${base(branchId)}/accounts/${accountId}`, headers(token, csrf));

const listFiscalYears = (branchId: string, token: string) =>
  apiClient.get<readonly FiscalYear[]>(`${base(branchId)}/fiscal-years`, headers(token));
const createFiscalYear = (branchId: string, input: FiscalYearInput, token: string, csrf: string) =>
  apiClient.post<FiscalYear, FiscalYearInput>(`${base(branchId)}/fiscal-years`, input, headers(token, csrf));
const updateFiscalYear = (
  branchId: string,
  fiscalYearId: string,
  input: FiscalYearChanges,
  token: string,
  csrf: string,
) =>
  apiClient.patch<FiscalYear, FiscalYearChanges>(
    `${base(branchId)}/fiscal-years/${fiscalYearId}`,
    input,
    headers(token, csrf),
  );
const deleteFiscalYear = (branchId: string, fiscalYearId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${base(branchId)}/fiscal-years/${fiscalYearId}`, headers(token, csrf));

const getOpeningBalances = (branchId: string, fiscalYearId: string, token: string) =>
  apiClient.get<OpeningBalances>(`${base(branchId)}/fiscal-years/${fiscalYearId}/opening-balances`, headers(token));
const saveOpeningBalances = (
  branchId: string,
  fiscalYearId: string,
  entries: readonly OpeningEntry[],
  token: string,
  csrf: string,
) =>
  apiClient.put<Readonly<{ saved: number; balances: OpeningBalances }>, { entries: readonly OpeningEntry[] }>(
    `${base(branchId)}/fiscal-years/${fiscalYearId}/opening-balances`,
    { entries },
    headers(token, csrf),
  );

const previewCarryForward = (branchId: string, fiscalYearId: string, surplusAccountId: string, token: string) =>
  apiClient.get<CarryForwardPreview>(
    `${base(branchId)}/fiscal-years/${fiscalYearId}/carry-forward${surplusAccountId ? `?surplusAccountId=${surplusAccountId}` : ""}`,
    headers(token),
  );
const carryForward = (branchId: string, fiscalYearId: string, surplusAccountId: string, token: string, csrf: string) =>
  apiClient.post<Readonly<{ saved: number; balances: OpeningBalances }>, { surplusAccountId?: string }>(
    `${base(branchId)}/fiscal-years/${fiscalYearId}/carry-forward`,
    surplusAccountId ? { surplusAccountId } : {},
    headers(token, csrf),
  );

export {
  carryForward,
  createAccount,
  createFiscalYear,
  deleteAccount,
  deleteFiscalYear,
  getOpeningBalances,
  listAccounts,
  listFiscalYears,
  loadStandardChart,
  previewCarryForward,
  saveOpeningBalances,
  setAccountStatus,
  updateAccount,
  updateFiscalYear,
};
