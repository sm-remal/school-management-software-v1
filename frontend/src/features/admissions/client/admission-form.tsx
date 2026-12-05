"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { checkPhotoFile, FormMessage, useObjectUrl } from "@/components/shared";
import { acceptedPhotoTypes } from "@/components/shared/photo-box";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AcademicYear } from "@/features/academic-setup/types/academic-year.types";
import type { SchoolClass } from "@/features/classes/types/class.types";
import {
  type Admission,
  type AdmissionInput,
  guardianRelations,
  relationLabels,
  residentialLabels,
} from "../types/admission.types";

const selectClassName =
  "block h-10 w-full border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const documentOptions = [
  "Birth certificate",
  "Previous school TC",
  "Previous result sheet",
  "Student photo",
  "Guardian NID copy",
] as const;

const phonePattern = /^\+?[0-9][0-9 -]{5,19}$/;
const optionalPhone = z
  .string()
  .trim()
  .refine((value) => value === "" || phonePattern.test(value), "Enter a valid phone number");

// 17-digit birth registration number; spaces and dashes are removed. Empty is allowed.
const birthRegistrationField = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .refine((value) => value === "" || /^\d{17}$/.test(value), "Enter all 17 digits");

const admissionFormSchema = z.object({
  applicantName: z.string().trim().min(1, "Student name is required").max(160),
  applicantNameBn: z.string().trim().max(160),
  birthCertificateNo: birthRegistrationField,
  dateOfBirth: z.string().min(1, "Date of birth is required"),
  gender: z.enum(["MALE", "FEMALE", "OTHER"], { message: "Select a gender" }),
  phone: optionalPhone,
  email: z
    .string()
    .trim()
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email"),
  fatherName: z.string().trim().max(160),
  fatherPhone: optionalPhone,
  motherName: z.string().trim().max(160),
  motherPhone: optionalPhone,
  guardianRelation: z.enum([
    "FATHER",
    "MOTHER",
    "GRANDFATHER",
    "GRANDMOTHER",
    "UNCLE",
    "AUNT",
    "BROTHER",
    "SISTER",
    "LEGAL_GUARDIAN",
    "OTHER",
  ]),
  guardianName: z.string().trim().min(1, "Guardian name is required").max(160),
  guardianPhone: z
    .string()
    .trim()
    .min(1, "Guardian phone is required")
    .regex(phonePattern, "Enter a valid phone number"),
  presentAddress: z.string().trim().max(500),
  previousSchool: z.string().trim().max(200),
  residentialStatus: z.enum(["", "RESIDENT", "NON_RESIDENT", "DAY_CARE"]),
  isHifz: z.boolean(),
  documentChecklist: z.array(z.string()),
  academicYearId: z.string().min(1, "Select an academic year"),
  appliedClassId: z.string().min(1, "Select a class"),
  appliedGroupStreamId: z.string(),
  mediumId: z.string(),
});

type AdmissionFormValues = z.input<typeof admissionFormSchema>;

const emptyAdmissionValues = (academicYearId: string): AdmissionFormValues => ({
  applicantName: "",
  applicantNameBn: "",
  birthCertificateNo: "",
  dateOfBirth: "",
  gender: "" as unknown as "MALE",
  phone: "",
  email: "",
  fatherName: "",
  fatherPhone: "",
  motherName: "",
  motherPhone: "",
  guardianRelation: "FATHER",
  guardianName: "",
  guardianPhone: "",
  presentAddress: "",
  previousSchool: "",
  residentialStatus: "",
  isHifz: false,
  documentChecklist: [],
  academicYearId,
  appliedClassId: "",
  appliedGroupStreamId: "",
  mediumId: "",
});

const admissionToFormValues = (admission: Admission): AdmissionFormValues => ({
  applicantName: admission.applicantName,
  applicantNameBn: admission.applicantNameBn ?? "",
  birthCertificateNo: admission.birthCertificateNo ?? "",
  dateOfBirth: admission.dateOfBirth ?? "",
  gender: admission.gender ?? ("" as unknown as "MALE"),
  phone: admission.phone ?? "",
  email: admission.email ?? "",
  fatherName: admission.fatherName ?? "",
  fatherPhone: admission.fatherPhone ?? "",
  motherName: admission.motherName ?? "",
  motherPhone: admission.motherPhone ?? "",
  guardianRelation: admission.guardianRelation ?? "OTHER",
  guardianName: admission.guardianName ?? "",
  guardianPhone: admission.guardianPhone ?? "",
  presentAddress: admission.presentAddress ?? "",
  previousSchool: admission.previousSchool ?? "",
  residentialStatus: admission.residentialStatus ?? "",
  isHifz: admission.isHifz,
  documentChecklist: [...admission.documentChecklist],
  academicYearId: admission.academicYearId ?? "",
  appliedClassId: admission.appliedClassId ?? "",
  appliedGroupStreamId: admission.appliedGroupStreamId ?? "",
  mediumId: admission.mediumId ?? "",
});

const blankToNull = (value: string): string | null => (value === "" ? null : value);

const toAdmissionInput = (values: AdmissionFormValues): AdmissionInput => {
  const data = admissionFormSchema.parse(values);
  return {
    applicantName: data.applicantName,
    applicantNameBn: blankToNull(data.applicantNameBn),
    birthCertificateNo: blankToNull(data.birthCertificateNo),
    dateOfBirth: data.dateOfBirth,
    gender: data.gender,
    phone: blankToNull(data.phone),
    email: blankToNull(data.email),
    fatherName: blankToNull(data.fatherName),
    fatherPhone: blankToNull(data.fatherPhone),
    motherName: blankToNull(data.motherName),
    motherPhone: blankToNull(data.motherPhone),
    guardianName: data.guardianName,
    guardianPhone: data.guardianPhone,
    guardianRelation: data.guardianRelation,
    presentAddress: blankToNull(data.presentAddress),
    previousSchool: blankToNull(data.previousSchool),
    residentialStatus: data.residentialStatus === "" ? null : data.residentialStatus,
    isHifz: data.isHifz,
    documentChecklist: data.documentChecklist,
    academicYearId: data.academicYearId,
    appliedClassId: data.appliedClassId,
    appliedGroupStreamId: blankToNull(data.appliedGroupStreamId),
    mediumId: blankToNull(data.mediumId),
  };
};

type FieldProps = Readonly<{ id: string; label: string; error?: string | undefined; children: ReactNode }>;

const Field = ({ id, label, error, children }: FieldProps) => (
  <label className="block space-y-2 text-sm font-medium" htmlFor={id}>
    <span className="block">{label}</span>
    {children}
    <FormMessage id={`${id}-error`} message={error} />
  </label>
);

type Option = Readonly<{ id: string; name: string }>;

type AdmissionFormProps = Readonly<{
  editing: Admission | null;
  academicYears: readonly AcademicYear[];
  classes: readonly SchoolClass[];
  groupStreams: readonly Option[];
  mediums: readonly Option[];
  defaultAcademicYearId: string;
  isSaving: boolean;
  // Shows the optional photo picker (uploading needs admissions.create).
  canAttachPhoto: boolean;
  // The chosen photo is uploaded right after the application is saved.
  onSubmit: (input: AdmissionInput, photo: File | null) => void;
  onCancel: () => void;
}>;

const AdmissionForm = ({
  editing,
  academicYears,
  classes,
  groupStreams,
  mediums,
  defaultAcademicYearId,
  isSaving,
  canAttachPhoto,
  onSubmit,
  onCancel,
}: AdmissionFormProps) => {
  const form = useForm<AdmissionFormValues>({
    defaultValues: editing ? admissionToFormValues(editing) : emptyAdmissionValues(defaultAcademicYearId),
    resolver: zodResolver(admissionFormSchema),
  });
  const errors = form.formState.errors;
  const relation = useWatch({ control: form.control, name: "guardianRelation" });
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoPreview = useObjectUrl(photo);

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    const problem = checkPhotoFile(file);
    setPhotoError(problem);
    setPhoto(problem ? null : file);
  };

  const copyParent = (): void => {
    const name = form.getValues(relation === "MOTHER" ? "motherName" : "fatherName");
    const phone = form.getValues(relation === "MOTHER" ? "motherPhone" : "fatherPhone");
    form.setValue("guardianName", name, { shouldValidate: true });
    form.setValue("guardianPhone", phone, { shouldValidate: true });
  };

  return (
    <form
      className="space-y-6 border border-border bg-card p-5"
      noValidate
      onSubmit={form.handleSubmit((values) => onSubmit(toAdmissionInput(values), photo))}
    >
      <h2 className="font-heading text-lg font-semibold">
        {editing ? `Edit application ${editing.applicationNo}` : "New admission application"}
      </h2>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-muted-foreground">Admission for</legend>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Field error={errors.academicYearId?.message} id="admission-year" label="Academic year *">
            <select className={selectClassName} id="admission-year" {...form.register("academicYearId")}>
              <option value="">Select</option>
              {academicYears.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                  {year.isCurrent ? " (Current)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field error={errors.appliedClassId?.message} id="admission-class" label="Class *">
            <select className={selectClassName} id="admission-class" {...form.register("appliedClassId")}>
              <option value="">Select</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="admission-group" label="Group / stream">
            <select className={selectClassName} id="admission-group" {...form.register("appliedGroupStreamId")}>
              <option value="">None</option>
              {groupStreams.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id="admission-medium" label="Medium">
            <select className={selectClassName} id="admission-medium" {...form.register("mediumId")}>
              <option value="">None</option>
              {mediums.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-muted-foreground">Student</legend>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Field error={errors.applicantName?.message} id="admission-name" label="Name (English) *">
            <Input id="admission-name" {...form.register("applicantName")} />
          </Field>
          <Field error={errors.applicantNameBn?.message} id="admission-name-bn" label="Name (Bangla)">
            <Input id="admission-name-bn" lang="bn" {...form.register("applicantNameBn")} />
          </Field>
          <Field
            error={errors.birthCertificateNo?.message}
            id="admission-birth-registration"
            label="Birth registration no."
          >
            <Input
              autoComplete="off"
              id="admission-birth-registration"
              inputMode="numeric"
              maxLength={24}
              placeholder="17 digits"
              {...form.register("birthCertificateNo")}
            />
          </Field>
          <Field error={errors.dateOfBirth?.message} id="admission-dob" label="Date of birth *">
            <Input id="admission-dob" type="date" {...form.register("dateOfBirth")} />
          </Field>
          <Field error={errors.gender?.message} id="admission-gender" label="Gender *">
            <select className={selectClassName} id="admission-gender" {...form.register("gender")}>
              <option value="">Select</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </Field>
          <Field id="admission-residential" label="Residential status">
            <select
              className={selectClassName}
              id="admission-residential"
              {...form.register("residentialStatus")}
            >
              <option value="">Not set</option>
              {Object.entries(residentialLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field error={errors.phone?.message} id="admission-phone" label="Student phone">
            <Input id="admission-phone" inputMode="tel" {...form.register("phone")} />
          </Field>
          <Field error={errors.email?.message} id="admission-email" label="Email">
            <Input id="admission-email" type="email" {...form.register("email")} />
          </Field>
          <Field id="admission-previous-school" label="Previous school">
            <Input id="admission-previous-school" {...form.register("previousSchool")} />
          </Field>
        </div>
        <div className="grid gap-4 md:grid-cols-[3fr_1fr]">
          <Field id="admission-address" label="Present address">
            <textarea
              className="block min-h-20 w-full border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              id="admission-address"
              {...form.register("presentAddress")}
            />
          </Field>
          <label className="flex items-center gap-2 self-center text-sm font-medium" htmlFor="admission-hifz">
            <input id="admission-hifz" type="checkbox" {...form.register("isHifz")} />
            Hifz student
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-muted-foreground">Parents and guardian</legend>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Field id="admission-father" label="Father's name">
            <Input id="admission-father" {...form.register("fatherName")} />
          </Field>
          <Field error={errors.fatherPhone?.message} id="admission-father-phone" label="Father's phone">
            <Input id="admission-father-phone" inputMode="tel" {...form.register("fatherPhone")} />
          </Field>
          <Field id="admission-mother" label="Mother's name">
            <Input id="admission-mother" {...form.register("motherName")} />
          </Field>
          <Field error={errors.motherPhone?.message} id="admission-mother-phone" label="Mother's phone">
            <Input id="admission-mother-phone" inputMode="tel" {...form.register("motherPhone")} />
          </Field>
          <Field id="admission-guardian-relation" label="Primary guardian (SMS contact) *">
            <select
              className={selectClassName}
              id="admission-guardian-relation"
              {...form.register("guardianRelation")}
            >
              {guardianRelations.map((value) => (
                <option key={value} value={value}>
                  {relationLabels[value]}
                </option>
              ))}
            </select>
          </Field>
          <Field error={errors.guardianName?.message} id="admission-guardian" label="Guardian name *">
            <Input id="admission-guardian" {...form.register("guardianName")} />
          </Field>
          <Field error={errors.guardianPhone?.message} id="admission-guardian-phone" label="Guardian phone *">
            <Input id="admission-guardian-phone" inputMode="tel" {...form.register("guardianPhone")} />
          </Field>
          {relation === "FATHER" || relation === "MOTHER" ? (
            <div className="flex items-end">
              <Button onClick={copyParent} size="sm" type="button" variant="outline">
                Use {relation === "FATHER" ? "father's" : "mother's"} details
              </Button>
            </div>
          ) : null}
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-muted-foreground">Documents received</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {documentOptions.map((option) => (
            <label className="flex items-center gap-2 text-sm" key={option}>
              <input type="checkbox" value={option} {...form.register("documentChecklist")} />
              {option}
            </label>
          ))}
        </div>
      </fieldset>

      {canAttachPhoto ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-muted-foreground">Photo (optional)</legend>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-32 w-28 items-center justify-center overflow-hidden border border-border bg-muted">
              {photoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
                <img alt="Chosen applicant photo" className="h-full w-full object-cover" src={photoPreview} />
              ) : (
                <span className="px-2 text-center text-xs text-muted-foreground">No photo chosen</span>
              )}
            </div>
            <div className="space-y-2">
              <input
                accept={acceptedPhotoTypes.join(",")}
                className="hidden"
                onChange={choosePhoto}
                ref={photoInputRef}
                type="file"
              />
              <div className="flex gap-2">
                <Button
                  disabled={isSaving}
                  onClick={() => photoInputRef.current?.click()}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {photo ? "Choose another" : editing?.photoFileId ? "Replace photo" : "Choose photo"}
                </Button>
                {photo ? (
                  <Button
                    disabled={isSaving}
                    onClick={() => setPhoto(null)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG or WebP, up to 2 MB. It becomes the student&apos;s photo on enrollment.
                {editing?.photoFileId && !photo ? " The current photo is kept unless you choose a new one." : ""}
              </p>
              {photoError ? (
                <p className="text-xs text-red-700" role="alert">
                  {photoError}
                </p>
              ) : null}
            </div>
          </div>
        </fieldset>
      ) : null}

      <div className="flex gap-2">
        <Button disabled={isSaving} type="submit">
          {isSaving ? "Saving…" : editing ? "Save changes" : "Submit application"}
        </Button>
        <Button disabled={isSaving} onClick={onCancel} type="button" variant="outline">
          Cancel
        </Button>
      </div>
    </form>
  );
};

export {
  AdmissionForm,
  admissionFormSchema,
  birthRegistrationField,
  documentOptions,
  toAdmissionInput,
};
export type { AdmissionFormValues };
