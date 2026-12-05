import type { ItemView, RunStatus } from "@/features/payroll-runs/types/payroll-run.types";
import { apiClient } from "@/lib/client/api-client";

type Payslip = Readonly<{ month: string; heading: readonly string[]; runStatus: RunStatus; item: ItemView }>;
import type {
  AssignInput,
  AssignManyInput,
  EmployeeSalary,
  SalaryOverview,
  SalaryPreview,
} from "../types/employee-salary.types";

const headers = (token: string, csrf?: string) => ({
  headers: {
    authorization: `Bearer ${token}`,
    ...(csrf ? { "x-csrf-token": csrf } : {}),
  },
});

const base = (branchId: string) => `/salary-assignments/branches/${branchId}`;

const getOverview = (branchId: string, date: string, token: string) =>
  apiClient.get<SalaryOverview>(`${base(branchId)}?date=${encodeURIComponent(date)}`, headers(token));
const getEmployeeSalary = (branchId: string, employeeId: string, date: string, token: string) =>
  apiClient.get<EmployeeSalary>(
    `${base(branchId)}/employees/${employeeId}?date=${encodeURIComponent(date)}`,
    headers(token),
  );
// A read: no CSRF token is needed, but a POST carries it anyway.
const previewSalary = (branchId: string, employeeId: string, input: AssignInput, token: string, csrf: string) =>
  apiClient.post<SalaryPreview, AssignInput>(
    `${base(branchId)}/employees/${employeeId}/preview`,
    input,
    headers(token, csrf),
  );
const assignSalary = (branchId: string, employeeId: string, input: AssignInput, token: string, csrf: string) =>
  apiClient.post<EmployeeSalary, AssignInput>(`${base(branchId)}/employees/${employeeId}`, input, headers(token, csrf));
const assignMany = (branchId: string, input: AssignManyInput, token: string, csrf: string) =>
  apiClient.post<Readonly<{ saved: number; overview: SalaryOverview }>, AssignManyInput>(
    `${base(branchId)}/bulk`,
    input,
    headers(token, csrf),
  );
const deleteAssignment = (branchId: string, assignmentId: string, token: string, csrf: string) =>
  apiClient.delete<null>(`${base(branchId)}/assignments/${assignmentId}`, headers(token, csrf));

// Payroll step 6: the employee's payslips from approved payrolls.
const listPayslips = (branchId: string, employeeId: string, token: string) =>
  apiClient.get<readonly Payslip[]>(`/salary-payments/branches/${branchId}/employees/${employeeId}/payslips`, headers(token));

export { assignMany, assignSalary, deleteAssignment, getEmployeeSalary, getOverview, listPayslips, previewSalary };
