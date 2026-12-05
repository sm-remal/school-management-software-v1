"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/salary-setup/client/salary-setup-shared";
import { listStudents } from "@/features/students/client/student-api";
import { type TransferPanelProps, transferMessage } from "@/features/transfers/client/transfer-shared";
import { queryKeys } from "@/lib/client/query-keys";
import { type CertificateCheck, type CertificateKind, type CertificateView, kindLabels } from "../types/certificate.types";
import { checkCertificateStudent, issueCertificate, printCertificate } from "./certificate-api";

// Issuing a certificate: find a student (any status, since a testimonial is
// often for one who has left), choose the kind, and fill in conduct, purpose
// and, for a testimonial, an optional public examination. A transcript lists
// the chosen years with a published annual result.

const emptyExam = { name: "", board: "", year: "", roll: "", registrationNo: "", result: "" };
const emptyForm = {
  conduct: "Good",
  purpose: "",
  withExam: false,
  exam: emptyExam,
  // Transcript years left out (every published year is in by default).
  skippedYears: [] as readonly string[],
};

const IssueCertificatePanel = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const [search, setSearch] = useState("");
  const [studentId, setStudentId] = useState<string | null>(null);
  const [kind, setKind] = useState<CertificateKind>("STUDENTSHIP");
  const [form, setForm] = useState(emptyForm);
  const [issued, setIssued] = useState<CertificateView | null>(null);

  const searchQuery = useQuery({
    enabled: search.trim().length >= 2,
    queryKey: queryKeys.certificates.search(branchId, search.trim()),
    queryFn: () => listStudents(branchId, { page: 1, pageSize: 20, search: search.trim() }, accessToken),
  });
  const checkQuery = useQuery({
    enabled: Boolean(studentId),
    queryKey: queryKeys.certificates.check(branchId, studentId ?? ""),
    queryFn: () => checkCertificateStudent(branchId, studentId ?? "", accessToken),
  });

  const exam = form.exam;
  const examReady = !form.withExam || (exam.name.trim().length >= 2 && /^\d{4}$/.test(exam.year.trim()));
  const transcriptYears = checkQuery.data?.data.transcriptYears ?? [];
  const chosenYears = transcriptYears
    .map((year) => year.academicYearId)
    .filter((id) => !form.skippedYears.includes(id));
  const yearsReady = kind !== "TRANSCRIPT" || chosenYears.length > 0;
  const issueMutation = useMutation({
    mutationFn: () =>
      issueCertificate(
        branchId,
        {
          kind,
          studentId: studentId ?? "",
          conduct: form.conduct.trim() || "Good",
          purpose: form.purpose.trim() || null,
          exam:
            kind === "TESTIMONIAL" && form.withExam
              ? {
                  name: exam.name.trim(),
                  board: exam.board.trim() || null,
                  year: exam.year.trim(),
                  roll: exam.roll.trim() || null,
                  registrationNo: exam.registrationNo.trim() || null,
                  result: exam.result.trim() || null,
                }
              : null,
          academicYearIds:
            kind === "TRANSCRIPT" && form.skippedYears.length > 0 ? chosenYears : null,
        },
        accessToken,
        requireCsrf(),
      ),
    onSuccess: async (response) => {
      setStudentId(null);
      setIssued(response.data);
      await onChanged(`${kindLabels[response.data.kind]} ${response.data.documentNo} issued for ${response.data.student.fullName}.`);
    },
    onError: (error) => onError(transferMessage(error, "The certificate could not be issued.")),
  });
  const printMutation = useMutation({
    mutationFn: (issueId: string) => printCertificate(branchId, issueId, accessToken, requireCsrf()),
    onSuccess: async () => onChanged(""),
    onError: (error) => onError(transferMessage(error, "The certificate could not be printed.")),
  });

  const examField = (key: keyof typeof emptyExam, label: string, placeholder?: string) => (
    <Field id={`exam-${key}`} label={label}>
      <Input
        id={`exam-${key}`}
        maxLength={key === "name" || key === "board" ? 100 : 30}
        onChange={(event) => setForm({ ...form, exam: { ...exam, [key]: event.target.value } })}
        placeholder={placeholder}
        value={exam[key]}
      />
    </Field>
  );

  const renderStudent = (check: CertificateCheck) => {
    const { student } = check;
    const blocked = check.blocked[kind];
    return (
      <div className="space-y-4 border border-border bg-card p-4">
        <div>
          <p className="text-lg font-medium">
            {student.fullName} <span className="text-sm font-normal text-muted-foreground">({student.studentNumber})</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {student.className
              ? `${student.className}${student.sectionName ? `, section ${student.sectionName}` : ""}${student.rollNumber ? `, roll ${student.rollNumber}` : ""} · ${student.academicYearName}`
              : "Not enrolled"}
            {student.status === "ACTIVE" ? "" : ` · ${student.status.replaceAll("_", " ").toLowerCase()}`}
          </p>
        </div>
        {check.dues > 0 ? (
          <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Note: {check.dues.toLocaleString("en-IN")} taka of fees is unpaid. This does not stop the certificate.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2" role="tablist">
          {(["STUDENTSHIP", "TESTIMONIAL", "TRANSCRIPT"] as const).map((entry) => (
            <Button key={entry} onClick={() => setKind(entry)} type="button" variant={kind === entry ? "default" : "outline"}>
              {kindLabels[entry]}
            </Button>
          ))}
        </div>
        {blocked ? (
          <p className="border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{blocked}.</p>
        ) : (
          <>
            {kind === "TRANSCRIPT" ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Years with a published annual result</legend>
                {transcriptYears.map((year) => (
                  <label className="flex items-center gap-2 text-sm" key={year.academicYearId}>
                    <input
                      checked={!form.skippedYears.includes(year.academicYearId)}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          skippedYears: event.target.checked
                            ? form.skippedYears.filter((id) => id !== year.academicYearId)
                            : [...form.skippedYears, year.academicYearId],
                        })
                      }
                      type="checkbox"
                    />
                    {year.academicYearName} · {year.className}
                  </label>
                ))}
                {yearsReady ? null : <p className="text-sm text-amber-800">Choose at least one year.</p>}
              </fieldset>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2">
              {kind === "TRANSCRIPT" ? null : (
                <Field id="certificate-conduct" label="Conduct and character">
                  <Input
                    id="certificate-conduct"
                    maxLength={100}
                    onChange={(event) => setForm({ ...form, conduct: event.target.value })}
                    value={form.conduct}
                  />
                </Field>
              )}
              <Field id="certificate-purpose" label="Purpose (optional)">
                <Input
                  id="certificate-purpose"
                  maxLength={200}
                  onChange={(event) => setForm({ ...form, purpose: event.target.value })}
                  placeholder="a passport, a bank account, admission elsewhere"
                  value={form.purpose}
                />
              </Field>
            </div>
            {kind === "TESTIMONIAL" ? (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    checked={form.withExam}
                    onChange={(event) => setForm({ ...form, withExam: event.target.checked })}
                    type="checkbox"
                  />
                  Mention a public examination the student passed (Dakhil, SSC, JDC …)
                </label>
                {form.withExam ? (
                  <div className="grid gap-4 md:grid-cols-3">
                    {examField("name", "Examination", "Dakhil")}
                    {examField("year", "Year", "2026")}
                    {examField("board", "Board (optional)", "Bangladesh Madrasah Education Board")}
                    {examField("roll", "Roll no. (optional)")}
                    {examField("registrationNo", "Registration no. (optional)")}
                    {examField("result", "Result (optional)", "GPA 5.00")}
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        <div className="flex gap-2">
          <Button
            disabled={
              Boolean(blocked) || issueMutation.isPending || !examReady || !yearsReady || !can("students.update")
            }
            onClick={() => issueMutation.mutate()}
            type="button"
          >
            Issue {kindLabels[kind].toLowerCase()}
          </Button>
          <Button onClick={() => setStudentId(null)} type="button" variant="outline">
            Choose another student
          </Button>
        </div>
        {can("students.update") ? null : (
          <p className="text-sm text-muted-foreground">Issuing a certificate needs the students update permission.</p>
        )}
      </div>
    );
  };

  if (studentId) {
    return (
      <div className="space-y-4">
        {checkQuery.isPending ? <LoadingState label="Checking the student" /> : null}
        {checkQuery.isError ? (
          <ErrorState description={transferMessage(checkQuery.error, "Please try again.")} title="The student could not be checked" />
        ) : null}
        {checkQuery.data ? renderStudent(checkQuery.data.data) : null}
      </div>
    );
  }

  const results = searchQuery.data?.data ?? [];
  return (
    <div className="space-y-4">
      {issued ? (
        <div className="flex flex-wrap items-center gap-3 border border-border bg-card p-4">
          <p className="text-sm">
            {kindLabels[issued.kind]} <b>{issued.documentNo}</b> for {issued.student.fullName} is ready.
          </p>
          <Button disabled={printMutation.isPending} onClick={() => printMutation.mutate(issued.id)} size="sm" type="button">
            Print now
          </Button>
          <Button onClick={() => setIssued(null)} size="sm" type="button" variant="outline">
            Close
          </Button>
        </div>
      ) : null}
      <div className="max-w-md">
        <Field id="certificate-search" label="Find a student">
          <Input
            id="certificate-search"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, student ID or phone (at least 2 letters)"
            value={search}
          />
        </Field>
      </div>
      {searchQuery.isFetching ? <LoadingState label="Searching" /> : null}
      {search.trim().length >= 2 && searchQuery.data && results.length === 0 ? (
        <p className="text-sm text-muted-foreground">No student matches.</p>
      ) : null}
      {results.length > 0 ? (
        <div className="overflow-x-auto border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <tbody className="divide-y divide-border">
              {results.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2 font-medium">{entry.fullName}</td>
                  <td className="px-3 py-2 text-muted-foreground">{entry.studentNumber}</td>
                  <td className="px-3 py-2 text-muted-foreground">{entry.status.replaceAll("_", " ").toLowerCase()}</td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      onClick={() => {
                        setForm(emptyForm);
                        setKind(entry.status === "ACTIVE" ? "STUDENTSHIP" : "TESTIMONIAL");
                        setIssued(null);
                        setStudentId(entry.id);
                      }}
                      size="sm"
                      type="button"
                    >
                      Choose
                    </Button>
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

export { IssueCertificatePanel };
