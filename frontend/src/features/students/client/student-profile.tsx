"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ErrorState, FormMessage, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecordHistory } from "@/features/audit-logs/client/record-history";
import { useAuth } from "@/features/auth/client/auth-provider";
import {
  type GuardianRelation,
  guardianRelations,
  relationLabels,
  residentialLabels,
} from "@/features/admissions/types/admission.types";
import { birthRegistrationField } from "@/features/admissions/client/admission-form";
import { listSections } from "@/features/sections/client/section-api";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { BLOOD_GROUPS } from "@/lib/shared/blood-groups";
import {
  type StudentDetail,
  type StudentGuardian,
  type StudentProfileInput,
  studentStatusLabels,
} from "../types/student.types";
import {
  addGuardian,
  getStudent,
  updateEnrollment,
  updateGuardian,
  updateStudent,
} from "./student-api";
import { StudentPhoto } from "./student-photo";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";
const cardClassName = "space-y-4 border border-border bg-card p-5";

const phonePattern = /^\+?[0-9][0-9 -]{5,19}$/;

const getErrorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : "The change could not be saved. Please try again.";

const profileFormSchema = z.object({
  fullName: z.string().trim().min(1, "Name is required").max(160),
  fullNameBn: z.string().trim().max(160),
  birthCertificateNo: birthRegistrationField,
  dateOfBirth: z.string(),
  gender: z.enum(["", "MALE", "FEMALE", "OTHER"]),
  bloodGroup: z.string().trim().max(10),
  religion: z.string().trim().max(40),
  nationality: z.string().trim().max(60),
  phone: z
    .string()
    .trim()
    .refine((value) => value === "" || phonePattern.test(value), "Enter a valid phone number"),
  email: z
    .string()
    .trim()
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email"),
  presentAddress: z.string().trim().max(500),
  permanentAddress: z.string().trim().max(500),
  previousSchool: z.string().trim().max(200),
  residentialStatus: z.enum(["", "RESIDENT", "NON_RESIDENT", "DAY_CARE"]),
  isHifz: z.boolean(),
  legacyStudentNo: z.string().trim().max(40),
});

type ProfileFormValues = z.input<typeof profileFormSchema>;

const blankToNull = (value: string): string | null => (value === "" ? null : value);

const toProfileValues = (student: StudentDetail): ProfileFormValues => ({
  fullName: student.fullName,
  fullNameBn: student.fullNameBn ?? "",
  birthCertificateNo: student.birthCertificateNo ?? "",
  dateOfBirth: student.dateOfBirth ?? "",
  gender: student.gender ?? "",
  bloodGroup: student.bloodGroup ?? "",
  religion: student.religion ?? "",
  nationality: student.nationality ?? "",
  phone: student.phone ?? "",
  email: student.email ?? "",
  presentAddress: student.presentAddress ?? "",
  permanentAddress: student.permanentAddress ?? "",
  previousSchool: student.previousSchool ?? "",
  residentialStatus: student.residentialStatus ?? "",
  isHifz: student.isHifz,
  legacyStudentNo: student.legacyStudentNo ?? "",
});

const toProfileInput = (values: ProfileFormValues): StudentProfileInput => {
  const data = profileFormSchema.parse(values);
  return {
    fullName: data.fullName,
    fullNameBn: blankToNull(data.fullNameBn),
    birthCertificateNo: blankToNull(data.birthCertificateNo),
    dateOfBirth: blankToNull(data.dateOfBirth),
    gender: data.gender === "" ? null : data.gender,
    bloodGroup: blankToNull(data.bloodGroup),
    religion: blankToNull(data.religion),
    nationality: blankToNull(data.nationality),
    phone: blankToNull(data.phone),
    email: blankToNull(data.email),
    presentAddress: blankToNull(data.presentAddress),
    permanentAddress: blankToNull(data.permanentAddress),
    previousSchool: blankToNull(data.previousSchool),
    residentialStatus: data.residentialStatus === "" ? null : data.residentialStatus,
    isHifz: data.isHifz,
    legacyStudentNo: blankToNull(data.legacyStudentNo),
  };
};

const InfoRow = ({ label, value }: Readonly<{ label: string; value: ReactNode }>) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm">{value || "—"}</dd>
  </div>
);

type SessionProps = Readonly<{
  branchId: string;
  accessToken: string;
  requireCsrf: () => string;
  onSaved: (student: StudentDetail) => Promise<void>;
}>;

const EnrollmentCard = ({
  student,
  branchId,
  accessToken,
  requireCsrf,
  onSaved,
  canUpdate,
}: SessionProps & Readonly<{ student: StudentDetail; canUpdate: boolean }>) => {
  const enrollment = student.currentEnrollment;
  const [sectionId, setSectionId] = useState(enrollment?.section?.id ?? "");
  const [rollNumber, setRollNumber] = useState(enrollment?.rollNumber ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sectionsQuery = useQuery({
    enabled: canUpdate && enrollment !== null,
    queryKey: queryKeys.sections.list(
      branchId,
      enrollment?.academicYear.id ?? "",
      enrollment?.class.id ?? "",
    ),
    queryFn: () =>
      listSections(branchId, enrollment?.academicYear.id ?? "", enrollment?.class.id ?? "", accessToken),
  });
  const sections = (sectionsQuery.data?.data ?? []).filter(
    (item) => item.status === "ACTIVE" || item.id === enrollment?.section?.id,
  );

  const mutation = useMutation({
    mutationFn: () =>
      updateEnrollment(
        branchId,
        student.id,
        { sectionId: sectionId || null, rollNumber: sectionId && rollNumber.trim() ? rollNumber.trim() : null },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setError(null);
      setMessage(
        response.data.warnings.includes("SECTION_CAPACITY_EXCEEDED")
          ? "Saved. Warning: the section is now over its capacity."
          : "Class section and roll saved.",
      );
      await onSaved(response.data.student);
    },
    onError: (mutationError) => {
      setMessage(null);
      setError(getErrorMessage(mutationError));
    },
  });

  if (!enrollment) {
    return (
      <section className={cardClassName}>
        <h3 className="font-semibold">Current enrollment</h3>
        <p className="text-sm text-muted-foreground">This student has no active enrollment.</p>
      </section>
    );
  }

  return (
    <section className={cardClassName}>
      <h3 className="font-semibold">Current enrollment</h3>
      <dl className="grid gap-4 sm:grid-cols-3">
        <InfoRow label="Academic year" value={enrollment.academicYear.name} />
        <InfoRow label="Class" value={enrollment.class.name} />
        <InfoRow label="Since" value={enrollment.startDate} />
      </dl>
      {canUpdate ? (
        <form
          className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            mutation.mutate();
          }}
        >
          <label className="block space-y-2 text-sm font-medium" htmlFor="student-section">
            <span className="block">Section</span>
            <select
              className={selectClassName}
              id="student-section"
              onChange={(event) => {
                setSectionId(event.target.value);
                if (event.target.value !== (enrollment.section?.id ?? "")) {
                  setRollNumber("");
                }
              }}
              value={sectionId}
            >
              <option value="">Not assigned</option>
              {sections.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.capacity ? ` (capacity ${item.capacity})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-2 text-sm font-medium" htmlFor="student-roll">
            <span className="block">Roll number</span>
            <Input
              disabled={!sectionId}
              id="student-roll"
              maxLength={20}
              onChange={(event) => setRollNumber(event.target.value)}
              value={rollNumber}
            />
          </label>
          <div className="flex items-end">
            <Button disabled={mutation.isPending} type="submit">
              {mutation.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-4 sm:grid-cols-3">
          <InfoRow label="Section" value={enrollment.section?.name} />
          <InfoRow label="Roll" value={enrollment.rollNumber} />
        </dl>
      )}
      {message ? (
        <p className="text-sm text-green-800" role="status">
          {message}
        </p>
      ) : null}
      {error ? <ErrorState description={error} title="Enrollment could not be saved" /> : null}
    </section>
  );
};

const ProfileCard = ({
  student,
  branchId,
  accessToken,
  requireCsrf,
  onSaved,
  canUpdate,
}: SessionProps & Readonly<{ student: StudentDetail; canUpdate: boolean }>) => {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ProfileFormValues>({
    defaultValues: toProfileValues(student),
    resolver: zodResolver(profileFormSchema),
  });
  const errors = form.formState.errors;

  const mutation = useMutation({
    mutationFn: (values: ProfileFormValues) =>
      updateStudent(branchId, student.id, toProfileInput(values), accessToken, requireCsrf()),
    onSuccess: async (response) => {
      setError(null);
      setEditing(false);
      await onSaved(response.data);
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  if (!editing) {
    return (
      <section className={cardClassName}>
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Profile</h3>
          {canUpdate ? (
            <Button
              onClick={() => {
                form.reset(toProfileValues(student));
                setEditing(true);
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              Edit profile
            </Button>
          ) : null}
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <InfoRow label="Name (Bangla)" value={student.fullNameBn} />
          <InfoRow label="Birth registration no." value={student.birthCertificateNo} />
          <InfoRow label="Date of birth" value={student.dateOfBirth} />
          <InfoRow label="Gender" value={student.gender} />
          <InfoRow label="Blood group" value={student.bloodGroup} />
          <InfoRow label="Religion" value={student.religion} />
          <InfoRow label="Nationality" value={student.nationality} />
          <InfoRow
            label="Residential status"
            value={student.residentialStatus ? residentialLabels[student.residentialStatus] : null}
          />
          <InfoRow label="Hifz" value={student.isHifz ? "Yes" : "No"} />
          <InfoRow label="Phone" value={student.phone} />
          <InfoRow label="Email" value={student.email} />
          <InfoRow label="Previous school" value={student.previousSchool} />
          <InfoRow label="Previous-system ID" value={student.legacyStudentNo} />
          <InfoRow label="Present address" value={student.presentAddress} />
          <InfoRow label="Permanent address" value={student.permanentAddress} />
          <InfoRow label="Admission date" value={student.admissionDate} />
        </dl>
      </section>
    );
  }

  const text = (
    name: keyof ProfileFormValues,
    label: string,
    props: Readonly<{ type?: string; lang?: string; inputMode?: "numeric" }> = {},
  ) => (
    <label className="block space-y-2 text-sm font-medium" htmlFor={`profile-${name}`}>
      <span className="block">{label}</span>
      <Input id={`profile-${name}`} {...props} {...form.register(name)} />
      <FormMessage id={`profile-${name}-error`} message={errors[name]?.message} />
    </label>
  );

  return (
    <form
      className={cardClassName}
      noValidate
      onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
    >
      <h3 className="font-semibold">Edit profile</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {text("fullName", "Name (English) *")}
        {text("fullNameBn", "Name (Bangla)", { lang: "bn" })}
        {text("birthCertificateNo", "Birth registration no. (17 digits)", { inputMode: "numeric" })}
        {text("dateOfBirth", "Date of birth", { type: "date" })}
        <label className="block space-y-2 text-sm font-medium" htmlFor="profile-gender">
          <span className="block">Gender</span>
          <select className={selectClassName} id="profile-gender" {...form.register("gender")}>
            <option value="">Not set</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
          </select>
        </label>
        <label className="block space-y-2 text-sm font-medium" htmlFor="profile-bloodGroup">
          <span className="block">Blood group</span>
          <select className={selectClassName} id="profile-bloodGroup" {...form.register("bloodGroup")}>
            <option value="">Not set</option>
            {BLOOD_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        </label>
        {text("religion", "Religion")}
        {text("nationality", "Nationality")}
        <label className="block space-y-2 text-sm font-medium" htmlFor="profile-residential">
          <span className="block">Residential status</span>
          <select className={selectClassName} id="profile-residential" {...form.register("residentialStatus")}>
            <option value="">Not set</option>
            {Object.entries(residentialLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {text("phone", "Phone")}
        {text("email", "Email", { type: "email" })}
        {text("previousSchool", "Previous school")}
        {text("legacyStudentNo", "Previous-system ID")}
        {text("presentAddress", "Present address")}
        {text("permanentAddress", "Permanent address")}
        <label className="flex items-center gap-2 self-end text-sm font-medium" htmlFor="profile-hifz">
          <input id="profile-hifz" type="checkbox" {...form.register("isHifz")} />
          Hifz student
        </label>
      </div>
      {error ? <ErrorState description={error} title="Profile could not be saved" /> : null}
      <div className="flex gap-2">
        <Button disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Saving…" : "Save profile"}
        </Button>
        <Button disabled={mutation.isPending} onClick={() => setEditing(false)} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

type GuardianDraft = Readonly<{
  name: string;
  phone: string;
  relation: GuardianRelation;
  email: string;
  occupation: string;
  address: string;
  isPrimary: boolean;
}>;

const toDraft = (guardian: StudentGuardian | null): GuardianDraft => ({
  name: guardian?.name ?? "",
  phone: guardian?.phone ?? "",
  relation: guardian?.relation ?? "FATHER",
  email: guardian?.email ?? "",
  occupation: guardian?.occupation ?? "",
  address: guardian?.address ?? "",
  isPrimary: guardian?.isPrimary ?? false,
});

const validateDraft = (draft: GuardianDraft): string | null => {
  if (draft.name.trim() === "") return "Guardian name is required.";
  if (!phonePattern.test(draft.phone.trim())) return "Enter a valid guardian phone number.";
  if (draft.email.trim() !== "" && !z.email().safeParse(draft.email.trim()).success) {
    return "Enter a valid email address.";
  }
  return null;
};

const GuardiansCard = ({
  student,
  branchId,
  accessToken,
  requireCsrf,
  onSaved,
  canUpdate,
}: SessionProps & Readonly<{ student: StudentDetail; canUpdate: boolean }>) => {
  // null = no form open, "new" = add form, otherwise the guardian being edited.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<GuardianDraft>(toDraft(null));
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const problem = validateDraft(draft);
      if (problem) {
        throw new ApiError(problem, { status: 400, code: "VALIDATION_ERROR" });
      }
      const input = {
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        relation: draft.relation,
        email: blankToNull(draft.email.trim()),
        occupation: blankToNull(draft.occupation.trim()),
        address: blankToNull(draft.address.trim()),
        isPrimary: draft.isPrimary,
      };
      return editingId === "new"
        ? addGuardian(branchId, student.id, input, accessToken, requireCsrf())
        : updateGuardian(branchId, student.id, editingId ?? "", input, accessToken, requireCsrf());
    },
    onSuccess: async (response) => {
      setError(null);
      setEditingId(null);
      await onSaved(response.data);
    },
    onError: (mutationError) => setError(getErrorMessage(mutationError)),
  });

  const open = (guardian: StudentGuardian | null): void => {
    setError(null);
    setDraft(toDraft(guardian));
    setEditingId(guardian?.guardianId ?? "new");
  };

  const setField = <K extends keyof GuardianDraft>(key: K, value: GuardianDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const editingPrimary =
    editingId !== null &&
    editingId !== "new" &&
    student.guardians.some((item) => item.guardianId === editingId && item.isPrimary);

  return (
    <section className={cardClassName}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Guardians</h3>
        {canUpdate && editingId === null ? (
          <Button onClick={() => open(null)} size="sm" type="button" variant="outline">
            Add guardian
          </Button>
        ) : null}
      </div>
      {student.guardians.length === 0 ? (
        <p className="text-sm text-muted-foreground">No guardian is linked yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {student.guardians.map((guardian) => (
            <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={guardian.guardianId}>
              <div>
                <p className="font-medium">
                  {guardian.name}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ({relationLabels[guardian.relation]})
                  </span>
                  {guardian.isPrimary ? (
                    <span className="ml-2 bg-blue-100 px-2 py-0.5 text-xs text-blue-800">Primary · SMS</span>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {[guardian.phone, guardian.email, guardian.occupation].filter(Boolean).join(" · ") || "—"}
                </p>
              </div>
              {canUpdate && editingId === null ? (
                <Button onClick={() => open(guardian)} size="sm" type="button" variant="outline">
                  Edit
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editingId !== null ? (
        <form
          className="space-y-3 border border-border p-4"
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            mutation.mutate();
          }}
        >
          <h4 className="text-sm font-semibold">{editingId === "new" ? "Add guardian" : "Edit guardian"}</h4>
          {editingId !== "new" ? (
            <p className="text-xs text-muted-foreground">
              Changes to name and contact details also apply to this guardian&apos;s other children.
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-name">
              <span className="block">Name *</span>
              <Input id="guardian-name" onChange={(event) => setField("name", event.target.value)} value={draft.name} />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-phone">
              <span className="block">Phone *</span>
              <Input
                id="guardian-phone"
                inputMode="tel"
                onChange={(event) => setField("phone", event.target.value)}
                value={draft.phone}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-relation">
              <span className="block">Relation</span>
              <select
                className={selectClassName}
                id="guardian-relation"
                onChange={(event) => setField("relation", event.target.value as GuardianRelation)}
                value={draft.relation}
              >
                {guardianRelations.map((value) => (
                  <option key={value} value={value}>
                    {relationLabels[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-email">
              <span className="block">Email</span>
              <Input
                id="guardian-email"
                onChange={(event) => setField("email", event.target.value)}
                type="email"
                value={draft.email}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-occupation">
              <span className="block">Occupation</span>
              <Input
                id="guardian-occupation"
                onChange={(event) => setField("occupation", event.target.value)}
                value={draft.occupation}
              />
            </label>
            <label className="block space-y-2 text-sm font-medium" htmlFor="guardian-address">
              <span className="block">Address</span>
              <Input
                id="guardian-address"
                onChange={(event) => setField("address", event.target.value)}
                value={draft.address}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm font-medium" htmlFor="guardian-primary">
            <input
              checked={draft.isPrimary}
              disabled={editingPrimary}
              id="guardian-primary"
              onChange={(event) => setField("isPrimary", event.target.checked)}
              type="checkbox"
            />
            Primary guardian (receives SMS)
            {editingPrimary ? (
              <span className="text-xs font-normal text-muted-foreground">
                — make another guardian primary to change this
              </span>
            ) : null}
          </label>
          {error ? <ErrorState description={error} title="Guardian could not be saved" /> : null}
          <div className="flex gap-2">
            <Button disabled={mutation.isPending} type="submit">
              {mutation.isPending ? "Saving…" : "Save guardian"}
            </Button>
            <Button disabled={mutation.isPending} onClick={() => setEditingId(null)} type="button" variant="outline">
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
};

type StudentProfileProps = Readonly<{
  studentId: string;
  branchId: string;
  accessToken: string;
  csrfToken: string | null;
  canUpdate: boolean;
  onClose: () => void;
}>;

const StudentProfile = ({
  studentId,
  branchId,
  accessToken,
  csrfToken,
  canUpdate,
  onClose,
}: StudentProfileProps) => {
  const queryClient = useQueryClient();
  // The server also checks the branch; this only hides the card.
  const canSeeHistory = useAuth().permissionCodes.includes("audit-logs.read");
  const studentQuery = useQuery({
    queryKey: queryKeys.students.detail(branchId, studentId),
    queryFn: () => getStudent(branchId, studentId, accessToken),
  });

  const requireCsrf = (): string => {
    if (!csrfToken) {
      throw new ApiError("Your session is not ready.", { status: 401, code: "SESSION_NOT_READY" });
    }
    return csrfToken;
  };

  const onSaved = async (student: StudentDetail): Promise<void> => {
    queryClient.setQueryData(queryKeys.students.detail(branchId, studentId), {
      success: true,
      message: "",
      data: student,
    });
    await queryClient.invalidateQueries({ queryKey: [...queryKeys.students.all(branchId), "list"] });
  };

  if (studentQuery.isPending) {
    return <LoadingState label="Loading student" />;
  }
  if (studentQuery.isError) {
    return <ErrorState description={getErrorMessage(studentQuery.error)} title="Student could not be loaded" />;
  }

  const student = studentQuery.data.data;
  const session = { branchId, accessToken, requireCsrf, onSaved };

  return (
    <section aria-label={`Student ${student.fullName}`} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border border-border bg-card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <StudentPhoto
            accessToken={accessToken}
            branchId={branchId}
            canUpdate={canUpdate}
            onChanged={async () => {
              await queryClient.invalidateQueries({
                queryKey: queryKeys.students.detail(branchId, studentId),
              });
              await queryClient.invalidateQueries({
                queryKey: [...queryKeys.students.all(branchId), "list"],
              });
            }}
            photoFileId={student.photoFileId}
            requireCsrf={requireCsrf}
            studentId={student.id}
            studentName={student.fullName}
          />
        <div>
          <h2 className="font-heading text-xl font-semibold">
            {student.fullName}
            {student.fullNameBn ? (
              <span className="ml-2 font-normal text-muted-foreground" lang="bn">
                {student.fullNameBn}
              </span>
            ) : null}
          </h2>
          <p className="text-sm text-muted-foreground">
            ID {student.studentNumber}
            {student.currentEnrollment
              ? ` · ${student.currentEnrollment.class.name}${
                  student.currentEnrollment.section ? ` (${student.currentEnrollment.section.name})` : ""
                }${student.currentEnrollment.rollNumber ? ` · Roll ${student.currentEnrollment.rollNumber}` : ""}`
              : ""}
          </p>
        </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={
              student.status === "ACTIVE"
                ? "bg-green-100 px-2 py-1 text-xs text-green-800"
                : "bg-muted px-2 py-1 text-xs text-muted-foreground"
            }
          >
            {studentStatusLabels[student.status]}
          </span>
          <Button onClick={onClose} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      </div>

      <EnrollmentCard
        {...session}
        canUpdate={canUpdate}
        key={`enrollment-${student.currentEnrollment?.id ?? "none"}-${student.currentEnrollment?.section?.id ?? ""}-${student.currentEnrollment?.rollNumber ?? ""}`}
        student={student}
      />
      <ProfileCard {...session} canUpdate={canUpdate} student={student} />
      <GuardiansCard {...session} canUpdate={canUpdate} student={student} />

      <section className={cardClassName}>
        <h3 className="font-semibold">Enrollment history</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-4">Year</th>
                <th className="py-2 pr-4">Class</th>
                <th className="py-2 pr-4">Section</th>
                <th className="py-2 pr-4">Roll</th>
                <th className="py-2 pr-4">From</th>
                <th className="py-2 pr-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {student.enrollments.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 pr-4">{item.academicYear.name}</td>
                  <td className="py-2 pr-4">{item.class.name}</td>
                  <td className="py-2 pr-4">{item.section?.name ?? "—"}</td>
                  <td className="py-2 pr-4">{item.rollNumber ?? "—"}</td>
                  <td className="py-2 pr-4">{item.startDate}</td>
                  <td className="py-2 pr-4">{item.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {canSeeHistory ? <RecordHistory accessToken={accessToken} id={student.id} kind="STUDENT" /> : null}
    </section>
  );
};

export { StudentProfile, profileFormSchema, toProfileInput };
export type { ProfileFormValues };
