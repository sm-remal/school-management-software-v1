"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import {
  ConfirmActionButton,
  EmptyState,
  ErrorState,
  FormMessage,
  LoadingState,
  PageHeader,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/client/auth-provider";
import { listDepartments } from "@/features/departments/client/department-api";
import { listDesignations } from "@/features/designations/client/designation-api";
import { listShifts } from "@/features/shifts/client/shift-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { BLOOD_GROUPS } from "@/lib/shared/blood-groups";
import type {
  Employee,
  EmployeeInput,
  EmployeeListMeta,
  EmployeeListParams,
  EmployeeStatus,
  EmployeeType,
} from "../types/employee.types";
import {
  createEmployee,
  getEmployee,
  listEmployees,
  setEmployeeStatus,
  updateEmployee,
} from "./employee-api";
import { RecordHistory } from "@/features/audit-logs/client/record-history";
import { EmployeePhoto } from "./employee-photo";

const pageSize = 20;

const employeeTypeOptions = [
  { value: "TEACHER", label: "Teacher" },
  { value: "STAFF", label: "Staff" },
] as const;
const employmentTypeOptions = [
  { value: "PERMANENT", label: "Permanent" },
  { value: "CONTRACTUAL", label: "Contractual" },
  { value: "PART_TIME", label: "Part-time" },
  { value: "TEMPORARY", label: "Temporary" },
] as const;
const genderOptions = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
] as const;

const optionalDate = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a valid date");

const employeeFormSchema = z
  .object({
    employeeNo: z
      .string()
      .trim()
      .min(1, "Employee number is required")
      .max(40)
      .regex(
        /^[A-Za-z0-9][A-Za-z0-9/_-]*$/,
        "Use letters, numbers, slashes, hyphens, or underscores",
      ),
    firstName: z.string().trim().min(1, "First name is required").max(120),
    lastName: z.string().trim().max(120),
    employeeType: z.enum(["TEACHER", "STAFF"]),
    employmentType: z.enum(["", "PERMANENT", "CONTRACTUAL", "PART_TIME", "TEMPORARY"]),
    departmentId: z.string(),
    designationId: z.string(),
    shiftId: z.string(),
    phone: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || /^\+?[0-9][0-9 -]{5,19}$/.test(value),
        "Enter a valid phone number",
      ),
    email: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || z.email().safeParse(value).success,
        "Enter a valid email address",
      ),
    dateOfBirth: optionalDate,
    gender: z.enum(["", "MALE", "FEMALE", "OTHER"]),
    bloodGroup: z.string(),
    // The server checks the digits; a masked value ("••••1234") is not sent.
    nationalId: z.string().trim().max(30),
    bankName: z.string().trim().max(100),
    bankBranchName: z.string().trim().max(100),
    bankAccountName: z.string().trim().max(120),
    bankAccountNo: z.string().trim().max(30),
    address: z.string().trim().max(500),
    joiningDate: optionalDate,
    leavingDate: optionalDate,
    qualification: z.string().trim().max(200),
    specialization: z.string().trim().max(200),
  })
  .refine(
    (value) => !value.joiningDate || !value.leavingDate || value.joiningDate <= value.leavingDate,
    { message: "Leaving date must be on or after joining date", path: ["leavingDate"] },
  );

type EmployeeFormValues = z.input<typeof employeeFormSchema>;

const emptyFormValues: EmployeeFormValues = {
  employeeNo: "",
  firstName: "",
  lastName: "",
  employeeType: "TEACHER",
  employmentType: "",
  departmentId: "",
  designationId: "",
  shiftId: "",
  phone: "",
  email: "",
  dateOfBirth: "",
  gender: "",
  bloodGroup: "",
  nationalId: "",
  bankName: "",
  bankBranchName: "",
  bankAccountName: "",
  bankAccountNo: "",
  address: "",
  joiningDate: "",
  leavingDate: "",
  qualification: "",
  specialization: "",
};

const orNull = <T extends string>(value: T | ""): T | null => (value === "" ? null : value);

// A masked number ("••••1234") was never shown in full, so it is left as it is.
const isMasked = (value: string): boolean => value.includes("•");

const toEmployeeInput = (values: EmployeeFormValues): EmployeeInput => {
  const data = employeeFormSchema.parse(values);
  return {
    ...(isMasked(data.nationalId) ? {} : { nationalId: orNull(data.nationalId) }),
    ...(isMasked(data.bankAccountNo) ? {} : { bankAccountNo: orNull(data.bankAccountNo) }),
    bankName: orNull(data.bankName),
    bankBranchName: orNull(data.bankBranchName),
    bankAccountName: orNull(data.bankAccountName),
    employeeNo: data.employeeNo,
    firstName: data.firstName,
    lastName: orNull(data.lastName),
    employeeType: data.employeeType,
    employmentType: orNull(data.employmentType),
    departmentId: orNull(data.departmentId),
    designationId: orNull(data.designationId),
    shiftId: orNull(data.shiftId),
    phone: orNull(data.phone),
    email: orNull(data.email),
    dateOfBirth: orNull(data.dateOfBirth),
    gender: orNull(data.gender),
    bloodGroup: orNull(data.bloodGroup),
    address: orNull(data.address),
    joiningDate: orNull(data.joiningDate),
    leavingDate: orNull(data.leavingDate),
    // Teacher profile fields only apply to teachers; staff always send null.
    qualification: data.employeeType === "TEACHER" ? orNull(data.qualification) : null,
    specialization: data.employeeType === "TEACHER" ? orNull(data.specialization) : null,
  };
};

const toDateValue = (value: string | null): string => (value ? value.slice(0, 10) : "");

const toFormValues = (employee: Employee): EmployeeFormValues => ({
  employeeNo: employee.employeeNo,
  firstName: employee.firstName,
  lastName: employee.lastName ?? "",
  employeeType: employee.employeeType,
  employmentType: employee.employmentType ?? "",
  departmentId: employee.departmentId ?? "",
  designationId: employee.designationId ?? "",
  shiftId: employee.shiftId ?? "",
  phone: employee.phone ?? "",
  email: employee.email ?? "",
  dateOfBirth: toDateValue(employee.dateOfBirth),
  gender: employee.gender ?? "",
  bloodGroup: employee.bloodGroup ?? "",
  nationalId: employee.nationalId ?? "",
  bankName: employee.bankName ?? "",
  bankBranchName: employee.bankBranchName ?? "",
  bankAccountName: employee.bankAccountName ?? "",
  bankAccountNo: employee.bankAccountNo ?? "",
  address: employee.address ?? "",
  joiningDate: toDateValue(employee.joiningDate),
  leavingDate: toDateValue(employee.leavingDate),
  qualification: employee.teacherProfile?.qualification ?? "",
  specialization: employee.teacherProfile?.specialization ?? "",
});

// Only ACTIVE masters can be newly linked; keep the current value visible
// when editing an employee whose linked master was later deactivated.
const selectableOptions = <T extends { id: string; status: string }>(
  items: readonly T[],
  currentId: string,
): readonly T[] => items.filter((item) => item.status === "ACTIVE" || item.id === currentId);

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError
    ? error.message
    : "The employee change could not be completed. Please try again.";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

type FieldProps = Readonly<{
  id: string;
  label: string;
  error?: string | undefined;
  children: ReactNode;
}>;

const Field = ({ id, label, error, children }: FieldProps) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
    <FormMessage id={`${id}-error`} message={error} />
  </label>
);

type ListFilters = Readonly<{
  search: string;
  status: EmployeeStatus | "";
  employeeType: EmployeeType | "";
  departmentId: string;
  designationId: string;
}>;

const initialFilters: ListFilters = {
  search: "",
  status: "ACTIVE",
  employeeType: "",
  departmentId: "",
  designationId: "",
};

const EmployeeManagement = () => {
  const queryClient = useQueryClient();
  const { accessToken, assignedBranches, csrfToken, permissionCodes } = useAuth();

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ListFilters>(initialFilters);
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const branchId = selectedBranchId ?? assignedBranches[0]?.id ?? null;
  const canCreate = permissionCodes.includes("employees.create");
  const canUpdate = permissionCodes.includes("employees.update");
  const canDeactivate = permissionCodes.includes("employees.deactivate");
  const lookupsEnabled = branchId !== null && accessToken !== null;

  const listParams: EmployeeListParams = {
    page,
    pageSize,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.employeeType ? { employeeType: filters.employeeType } : {}),
    ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    ...(filters.designationId ? { designationId: filters.designationId } : {}),
  };

  const employeesQuery = useQuery({
    enabled: lookupsEnabled,
    queryKey: queryKeys.employees.list(branchId ?? "", listParams),
    queryFn: () => listEmployees(branchId ?? "", listParams, accessToken ?? ""),
    placeholderData: keepPreviousData,
  });
  const departmentsQuery = useQuery({
    enabled: lookupsEnabled,
    queryKey: queryKeys.departments.list(branchId ?? ""),
    queryFn: () => listDepartments(branchId ?? "", accessToken ?? ""),
  });
  const designationsQuery = useQuery({
    enabled: lookupsEnabled,
    queryKey: queryKeys.designations.list(branchId ?? ""),
    queryFn: () => listDesignations(branchId ?? "", accessToken ?? ""),
  });
  const shiftsQuery = useQuery({
    enabled: lookupsEnabled,
    queryKey: queryKeys.shifts.list(branchId ?? ""),
    queryFn: () => listShifts(branchId ?? "", accessToken ?? ""),
  });

  const departments = departmentsQuery.data?.data ?? [];
  const designations = designationsQuery.data?.data ?? [];
  const shifts = shiftsQuery.data?.data ?? [];

  const form = useForm<EmployeeFormValues>({
    defaultValues: emptyFormValues,
    resolver: zodResolver(employeeFormSchema),
  });
  const errors = form.formState.errors;
  const selectedEmployeeType = useWatch({ control: form.control, name: "employeeType" });

  const refreshEmployees = async (): Promise<void> => {
    if (branchId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.employees.all(branchId) });
    }
  };

  const closeForm = (): void => {
    setEditingEmployee(null);
    setIsFormOpen(false);
    form.reset(emptyFormValues);
  };

  const openCreateForm = (): void => {
    setActionError(null);
    setEditingEmployee(null);
    form.reset(emptyFormValues);
    setIsFormOpen(true);
  };

  // The list carries only the last digits of the NID and account number; the
  // detail gives them in full to users who may change the employee.
  const openEditForm = (employee: Employee): void => {
    setActionError(null);
    setEditingEmployee(employee);
    form.reset(toFormValues(employee));
    setIsFormOpen(true);
    if (!branchId || !accessToken) return;
    setLoadingDetail(true);
    getEmployee(branchId, employee.id, accessToken)
      .then((response) => {
        setEditingEmployee((current) => {
          if (current?.id === employee.id) form.reset(toFormValues(response.data));
          return current?.id === employee.id ? response.data : current;
        });
      })
      .catch((error: unknown) => setActionError(getErrorMessage(error)))
      .finally(() => setLoadingDetail(false));
  };

  const updateFilters = (next: Partial<ListFilters>): void => {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: EmployeeFormValues) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session or branch selection is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      const input = toEmployeeInput(values);
      return editingEmployee
        ? updateEmployee(branchId, editingEmployee.id, input, accessToken, csrfToken)
        : createEmployee(branchId, input, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshEmployees();
      setActionError(null);
      closeForm();
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: async ({
      employee,
      action,
    }: {
      employee: Employee;
      action: "activate" | "deactivate";
    }) => {
      if (!branchId || !accessToken || !csrfToken) {
        throw new ApiError("Your session is not ready.", {
          status: 401,
          code: "SESSION_NOT_READY",
        });
      }

      return setEmployeeStatus(branchId, employee.id, action, accessToken, csrfToken);
    },
    onSuccess: async () => {
      await refreshEmployees();
      setActionError(null);
    },
    onError: (error) => setActionError(getErrorMessage(error)),
  });

  if (!accessToken) {
    return (
      <ErrorState
        description="Refresh the page and sign in again if needed."
        title="Session is not ready"
      />
    );
  }

  if (assignedBranches.length === 0) {
    return (
      <EmptyState description="No active branch is assigned to this account." title="No branch access" />
    );
  }

  const currentDepartmentId = editingEmployee?.departmentId ?? "";
  const currentDesignationId = editingEmployee?.designationId ?? "";
  const currentShiftId = editingEmployee?.shiftId ?? "";
  const meta = employeesQuery.data?.meta as EmployeeListMeta | undefined;
  const employees = employeesQuery.data?.data ?? [];

  // Deactivating or editing the last employee on a later page can leave the
  // current page beyond the new last page; step back instead of showing an
  // empty list with no way to navigate. (Render-time update, no effect.)
  if (
    meta &&
    !employeesQuery.isPlaceholderData &&
    meta.totalPages > 0 &&
    page > meta.totalPages
  ) {
    setPage(meta.totalPages);
  }

  return (
    <section className="space-y-6">
      <PageHeader
        actions={
          canCreate ? (
            <Button className="bg-green-600 text-white hover:bg-green-700" onClick={openCreateForm} type="button">
              Add employee
            </Button>
          ) : undefined
        }
        description="Manage teacher and staff records for a branch."
        title="Employees"
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field id="employee-branch" label="Branch">
          <select
            className={selectClassName}
            id="employee-branch"
            onChange={(event) => {
              setSelectedBranchId(event.target.value);
              setFilters(initialFilters);
              setSearchInput("");
              setPage(1);
              closeForm();
            }}
            value={branchId ?? ""}
          >
            {assignedBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {actionError ? <ErrorState description={actionError} title="Employee change failed" /> : null}

      {isFormOpen ? (
        <form
          className="space-y-5 border border-border bg-card p-5"
          noValidate
          onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
        >
          <h2 className="font-heading text-lg font-semibold">
            {editingEmployee ? `Edit ${editingEmployee.fullName}` : "Add employee"}
          </h2>

          {editingEmployee && branchId && accessToken ? (
            <EmployeePhoto
              accessToken={accessToken}
              branchId={branchId}
              canUpdate={canUpdate}
              employeeId={editingEmployee.id}
              employeeName={editingEmployee.fullName}
              onChanged={refreshEmployees}
              // The list refreshes after a change; the form keeps its first copy.
              photoFileId={
                (employeesQuery.data?.data.find((entry) => entry.id === editingEmployee.id) ?? editingEmployee)
                  .photoFileId
              }
              requireCsrf={() => {
                if (!csrfToken) {
                  throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
                }
                return csrfToken;
              }}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field error={errors.employeeNo?.message} id="employee-no" label="Employee number *">
              <Input id="employee-no" {...form.register("employeeNo")} />
            </Field>
            <Field error={errors.firstName?.message} id="employee-first-name" label="First name *">
              <Input id="employee-first-name" {...form.register("firstName")} />
            </Field>
            <Field error={errors.lastName?.message} id="employee-last-name" label="Last name">
              <Input id="employee-last-name" {...form.register("lastName")} />
            </Field>

            <Field error={errors.employeeType?.message} id="employee-type" label="Employee type *">
              <select className={selectClassName} id="employee-type" {...form.register("employeeType")}>
                {employeeTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="employee-employment-type" label="Employment type">
              <select
                className={selectClassName}
                id="employee-employment-type"
                {...form.register("employmentType")}
              >
                <option value="">Not set</option>
                {employmentTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="employee-gender" label="Gender">
              <select className={selectClassName} id="employee-gender" {...form.register("gender")}>
                <option value="">Not set</option>
                {genderOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="employee-blood-group" label="Blood group">
              <select className={selectClassName} id="employee-blood-group" {...form.register("bloodGroup")}>
                <option value="">Not set</option>
                {BLOOD_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="employee-department" label="Department">
              <select
                className={selectClassName}
                id="employee-department"
                {...form.register("departmentId")}
              >
                <option value="">None</option>
                {selectableOptions(departments, currentDepartmentId).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.status === "ACTIVE" ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="employee-designation" label="Designation">
              <select
                className={selectClassName}
                id="employee-designation"
                {...form.register("designationId")}
              >
                <option value="">None</option>
                {selectableOptions(designations, currentDesignationId).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.status === "ACTIVE" ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="employee-shift" label="Shift">
              <select className={selectClassName} id="employee-shift" {...form.register("shiftId")}>
                <option value="">None</option>
                {selectableOptions(shifts, currentShiftId).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.code}){item.status === "ACTIVE" ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
            </Field>

            <Field error={errors.phone?.message} id="employee-phone" label="Phone">
              <Input id="employee-phone" inputMode="tel" {...form.register("phone")} />
            </Field>
            <Field error={errors.email?.message} id="employee-email" label="Email">
              <Input id="employee-email" type="email" {...form.register("email")} />
            </Field>
            <Field error={errors.dateOfBirth?.message} id="employee-dob" label="Date of birth">
              <Input id="employee-dob" type="date" {...form.register("dateOfBirth")} />
            </Field>

            <Field error={errors.joiningDate?.message} id="employee-joining" label="Joining date">
              <Input id="employee-joining" type="date" {...form.register("joiningDate")} />
            </Field>
            <Field error={errors.leavingDate?.message} id="employee-leaving" label="Leaving date">
              <Input id="employee-leaving" type="date" {...form.register("leavingDate")} />
            </Field>

            {selectedEmployeeType === "TEACHER" ? (
              <>
                <Field
                  error={errors.qualification?.message}
                  id="employee-qualification"
                  label="Qualification"
                >
                  <Input
                    id="employee-qualification"
                    placeholder="e.g. M.A. (Arabic), Kamil"
                    {...form.register("qualification")}
                  />
                </Field>
                <Field
                  error={errors.specialization?.message}
                  id="employee-specialization"
                  label="Specialization"
                >
                  <Input
                    id="employee-specialization"
                    placeholder="e.g. Hifz, Mathematics"
                    {...form.register("specialization")}
                  />
                </Field>
              </>
            ) : null}
          </div>

          <fieldset className="space-y-3 border border-border p-4">
            <legend className="px-1 text-sm font-medium">NID and bank account</legend>
            <p className="text-xs text-muted-foreground">
              Stored encrypted. Lists show only the last four digits.
              {editingEmployee?.identifiersMasked
                ? " You can see only the last digits; they stay as they are when you save."
                : ""}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field error={errors.nationalId?.message} id="employee-national-id" label="NID">
                <Input
                  autoComplete="off"
                  id="employee-national-id"
                  inputMode="numeric"
                  placeholder="10, 13 or 17 digits"
                  readOnly={editingEmployee?.identifiersMasked === true}
                  {...form.register("nationalId")}
                />
              </Field>
              <Field error={errors.bankName?.message} id="employee-bank-name" label="Bank">
                <Input id="employee-bank-name" placeholder="e.g. Islami Bank" {...form.register("bankName")} />
              </Field>
              <Field error={errors.bankBranchName?.message} id="employee-bank-branch" label="Bank branch">
                <Input id="employee-bank-branch" {...form.register("bankBranchName")} />
              </Field>
              <Field error={errors.bankAccountName?.message} id="employee-bank-account-name" label="Account name">
                <Input id="employee-bank-account-name" {...form.register("bankAccountName")} />
              </Field>
              <Field error={errors.bankAccountNo?.message} id="employee-bank-account-no" label="Account number">
                <Input
                  autoComplete="off"
                  id="employee-bank-account-no"
                  inputMode="numeric"
                  placeholder="5 to 20 digits"
                  readOnly={editingEmployee?.identifiersMasked === true}
                  {...form.register("bankAccountNo")}
                />
              </Field>
            </div>
          </fieldset>

          <Field error={errors.address?.message} id="employee-address" label="Address">
            <textarea
              className="block min-h-20 w-full max-w-2xl border border-input bg-background px-3 py-2"
              id="employee-address"
              {...form.register("address")}
            />
          </Field>

          <div className="flex gap-2">
            <Button disabled={saveMutation.isPending || loadingDetail} type="submit">
              {saveMutation.isPending
                ? "Saving…"
                : editingEmployee
                  ? "Save changes"
                  : "Create employee"}
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={closeForm}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {isFormOpen && editingEmployee && accessToken && permissionCodes.includes("audit-logs.read") ? (
        <RecordHistory accessToken={accessToken} id={editingEmployee.id} key={editingEmployee.id} kind="EMPLOYEE" />
      ) : null}

      <form
        className="grid items-end gap-4 border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6"
        onSubmit={(event) => {
          event.preventDefault();
          updateFilters({ search: searchInput.trim() });
        }}
      >
        <div className="lg:col-span-2">
          <Field id="employee-search" label="Search">
            <Input
              className="h-10 px-3 text-sm md:text-sm"
              id="employee-search"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Name, employee number, or phone"
              value={searchInput}
            />
          </Field>
        </div>
        <Field id="employee-filter-status" label="Status">
          <select
            className={selectClassName}
            id="employee-filter-status"
            onChange={(event) =>
              updateFilters({ status: event.target.value as ListFilters["status"] })
            }
            value={filters.status}
          >
            <option value="">Any</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </Field>
        <Field id="employee-filter-type" label="Type">
          <select
            className={selectClassName}
            id="employee-filter-type"
            onChange={(event) =>
              updateFilters({ employeeType: event.target.value as ListFilters["employeeType"] })
            }
            value={filters.employeeType}
          >
            <option value="">Any</option>
            {employeeTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="employee-filter-department" label="Department">
          <select
            className={selectClassName}
            id="employee-filter-department"
            onChange={(event) => updateFilters({ departmentId: event.target.value })}
            value={filters.departmentId}
          >
            <option value="">Any</option>
            {departments.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="employee-filter-designation" label="Designation">
          <select
            className={selectClassName}
            id="employee-filter-designation"
            onChange={(event) => updateFilters({ designationId: event.target.value })}
            value={filters.designationId}
          >
            <option value="">Any</option>
            {designations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex gap-2 lg:col-span-6">
          <Button className="bg-blue-600 text-white hover:bg-blue-700" type="submit">
            Search
          </Button>
          <Button
            className="bg-red-600 text-white hover:bg-red-700"
            onClick={() => {
              setSearchInput("");
              setFilters(initialFilters);
              setPage(1);
            }}
            type="button"
          >
            Clear filters
          </Button>
        </div>
      </form>

      {employeesQuery.isPending ? (
        <LoadingState label="Loading employees" />
      ) : employeesQuery.isError ? (
        <ErrorState
          description={getErrorMessage(employeesQuery.error)}
          title="Employees could not be loaded"
        />
      ) : employees.length === 0 ? (
        <EmptyState
          description="Adjust the filters or add the first employee for this branch."
          title="No employees found"
        />
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Employee No.</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Shift</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employees.map((employee) => (
                  <tr key={employee.id}>
                    <td className="px-4 py-4 font-mono text-xs">{employee.employeeNo}</td>
                    <td className="px-4 py-4 font-medium">{employee.fullName}</td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {employee.employeeType === "TEACHER" ? "Teacher" : "Staff"}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {employee.department?.name ?? "—"}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {employee.designation?.name ?? "—"}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">{employee.shift?.name ?? "—"}</td>
                    <td className="px-4 py-4 text-muted-foreground">{employee.phone ?? "—"}</td>
                    <td className="px-4 py-4">
                      <span
                        className={
                          employee.status === "ACTIVE"
                            ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                            : "bg-muted px-2 py-1 text-xs text-muted-foreground"
                        }
                      >
                        {employee.status}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-2">
                        {canUpdate ? (
                          <Button
                            onClick={() => openEditForm(employee)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Edit
                          </Button>
                        ) : null}
                        {employee.status === "ACTIVE" && canDeactivate ? (
                          <ConfirmActionButton
                            disabled={statusMutation.isPending}
                            onConfirm={() => statusMutation.mutate({ employee, action: "deactivate" })}
                            size="sm"
                            type="button"
                            variant="destructive"
                          >
                            Deactivate
                          </ConfirmActionButton>
                        ) : null}
                        {employee.status === "INACTIVE" && canUpdate ? (
                          <Button
                            disabled={statusMutation.isPending}
                            onClick={() => statusMutation.mutate({ employee, action: "activate" })}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Activate
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
              <p>
                Showing {(meta.page - 1) * meta.pageSize + 1}–
                {Math.min(meta.page * meta.pageSize, meta.total)} of {meta.total} employees
              </p>
              <div className="flex gap-2">
                <Button
                  disabled={page <= 1 || employeesQuery.isFetching}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Previous
                </Button>
                <Button
                  disabled={page >= meta.totalPages || employeesQuery.isFetching}
                  onClick={() => setPage((current) => current + 1)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
};

export { EmployeeManagement, employeeFormSchema, toEmployeeInput };
export type { EmployeeFormValues };
