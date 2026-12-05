"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { listAcademicYears } from "@/features/academic-setup/client/academic-year-api";
import { listClasses } from "@/features/classes/client/class-api";
import { Field, selectClassName } from "@/features/salary-setup/client/salary-setup-shared";
import { listSections } from "@/features/sections/client/section-api";
import { ReasonForm, type TransferPanelProps, transferMessage } from "@/features/transfers/client/transfer-shared";
import { queryKeys } from "@/lib/client/query-keys";
import type { StudentCardRow } from "../types/id-card.types";
import { listStudentCards, printIdCards, replaceCard } from "./id-card-api";
import { CardStatus, PhotoFlag, PrintBar, useSelection } from "./id-card-shared";

// Student ID cards by class or section of an academic year.

const StudentCards = ({ accessToken, requireCsrf, branchId, can, onChanged, onError }: TransferPanelProps) => {
  const [yearChoice, setYearChoice] = useState<string | null>(null);
  const [classChoice, setClassChoice] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState("");
  const [replacing, setReplacing] = useState<StudentCardRow | null>(null);
  const [replaced, setReplaced] = useState<Readonly<{ studentId: string; cardNo: string }> | null>(null);
  const { selected, toggle, setAll, clear } = useSelection();
  const canPrint = can("students.update");

  const yearsQuery = useQuery({
    queryKey: queryKeys.academicYears.list(branchId),
    queryFn: () => listAcademicYears(branchId, accessToken),
  });
  const classesQuery = useQuery({
    queryKey: queryKeys.classes.list(branchId),
    queryFn: () => listClasses(branchId, accessToken),
  });
  const years = (yearsQuery.data?.data ?? []).filter((year) => year.status === "ACTIVE");
  const classes = (classesQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");
  const yearId = yearChoice ?? years.find((year) => year.isCurrent)?.id ?? years[0]?.id ?? null;
  const classId = classChoice ?? classes[0]?.id ?? null;

  const sectionsQuery = useQuery({
    enabled: yearId !== null && classId !== null,
    queryKey: queryKeys.sections.list(branchId, yearId ?? "", classId ?? ""),
    queryFn: () => listSections(branchId, yearId ?? "", classId ?? "", accessToken),
  });
  const sections = (sectionsQuery.data?.data ?? []).filter((item) => item.status === "ACTIVE");

  const listQuery = useQuery({
    enabled: yearId !== null && classId !== null,
    queryKey: queryKeys.idCards.students(branchId, yearId ?? "", classId ?? "", sectionId),
    queryFn: () =>
      listStudentCards(
        branchId,
        { academicYearId: yearId ?? "", classId: classId ?? "", sectionId: sectionId || null },
        accessToken,
      ),
  });
  const students = listQuery.data?.data.students ?? [];

  const printMutation = useMutation({
    mutationFn: (ids: readonly string[]) =>
      printIdCards(branchId, { holder: "STUDENT", academicYearId: yearId ?? "", ids }, accessToken, requireCsrf()),
    onSuccess: async (cards) => {
      clear();
      setReplaced(null);
      await onChanged(`${cards.length} card(s) sent to the printer.`);
    },
    onError: (error) => onError(transferMessage(error, "The ID cards could not be printed.")),
  });
  const replaceMutation = useMutation({
    mutationFn: (input: { row: StudentCardRow; reason: string }) =>
      replaceCard(branchId, "STUDENT", input.row.card?.id ?? "", input.reason, accessToken, requireCsrf()),
    onSuccess: async (response, input) => {
      setReplacing(null);
      setReplaced({ studentId: input.row.studentId, cardNo: response.data.cardNo });
      await onChanged("");
    },
    onError: (error) => onError(transferMessage(error, "The card could not be replaced.")),
  });

  const changeFilter = (apply: () => void) => {
    apply();
    clear();
    setReplacing(null);
    setReplaced(null);
  };
  const allIds = students.map((row) => row.studentId);
  const missingPhotos = students.filter((row) => selected.has(row.studentId) && !row.hasPhoto).length;

  if (yearsQuery.isPending || classesQuery.isPending) return <LoadingState label="Loading classes" />;
  if (!yearId || !classId) {
    return <EmptyState description="Add an academic year and a class first." title="Nothing to choose" />;
  }

  return (
    <div className="space-y-4">
      <div className="grid max-w-3xl gap-4 md:grid-cols-3">
        <Field id="id-card-year" label="Academic year">
          <select
            className={selectClassName}
            id="id-card-year"
            onChange={(event) =>
              changeFilter(() => {
                setYearChoice(event.target.value);
                setSectionId("");
              })
            }
            value={yearId}
          >
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
                {year.isCurrent ? " (current)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field id="id-card-class" label="Class">
          <select
            className={selectClassName}
            id="id-card-class"
            onChange={(event) =>
              changeFilter(() => {
                setClassChoice(event.target.value);
                setSectionId("");
              })
            }
            value={classId}
          >
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="id-card-section" label="Section">
          <select
            className={selectClassName}
            id="id-card-section"
            onChange={(event) => changeFilter(() => setSectionId(event.target.value))}
            value={sectionId}
          >
            <option value="">All sections</option>
            {sections.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {listQuery.data ? (
        <p className="text-sm text-muted-foreground">
          Cards for {listQuery.data.data.academicYear.name} are valid until {listQuery.data.data.academicYear.validUntil}.
          Printing a card again keeps its number.
        </p>
      ) : null}
      {replaced ? (
        <div className="flex flex-wrap items-center gap-3 border border-border bg-card p-3 text-sm">
          <span>
            Duplicate card <b>{replaced.cardNo}</b> is ready.
          </span>
          <Button
            disabled={printMutation.isPending}
            onClick={() => printMutation.mutate([replaced.studentId])}
            size="sm"
            type="button"
          >
            Print now
          </Button>
        </div>
      ) : null}
      {replacing ? (
        <ReasonForm
          busy={replaceMutation.isPending}
          confirm="Replace card"
          hint="For a lost or damaged card. The old number stops being valid and a duplicate gets a new number."
          onBack={() => setReplacing(null)}
          onConfirm={(reason) => replaceMutation.mutate({ row: replacing, reason })}
          title={`Replace ${replacing.card?.cardNo ?? ""} (${replacing.fullName})`}
        />
      ) : null}
      {listQuery.isPending ? <LoadingState label="Loading students" /> : null}
      {listQuery.isError ? (
        <ErrorState description={transferMessage(listQuery.error, "Please try again.")} title="Students could not be loaded" />
      ) : null}
      {listQuery.data && students.length === 0 ? (
        <EmptyState description="No active students in this class or section." title="No students" />
      ) : null}
      {students.length > 0 ? (
        <>
          <PrintBar
            busy={printMutation.isPending}
            canPrint={canPrint}
            count={selected.size}
            missingPhotos={missingPhotos}
            onPrint={() => printMutation.mutate(allIds.filter((id) => selected.has(id)))}
            total={students.length}
          />
          <div className="overflow-x-auto border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      aria-label="Select all"
                      checked={selected.size === students.length}
                      onChange={(event) => setAll(allIds, event.target.checked)}
                      type="checkbox"
                    />
                  </th>
                  <th className="px-3 py-2">Student</th>
                  <th className="px-3 py-2">Class</th>
                  <th className="px-3 py-2">Photo</th>
                  <th className="px-3 py-2">Card</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {students.map((row) => (
                  <tr key={row.studentId}>
                    <td className="px-3 py-2">
                      <input
                        aria-label={`Select ${row.fullName}`}
                        checked={selected.has(row.studentId)}
                        onChange={() => toggle(row.studentId)}
                        type="checkbox"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {row.fullName}
                      <span className="block text-xs text-muted-foreground">{row.studentNumber}</span>
                    </td>
                    <td className="px-3 py-2">
                      {row.className}
                      {row.sectionName ? ` · ${row.sectionName}` : ""}
                      {row.rollNumber ? <span className="block text-xs text-muted-foreground">Roll {row.rollNumber}</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      <PhotoFlag hasPhoto={row.hasPhoto} />
                    </td>
                    <td className="px-3 py-2">
                      <CardStatus card={row.card} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {row.card && canPrint && !replacing ? (
                        <Button onClick={() => setReplacing(row)} size="sm" type="button" variant="outline">
                          Replace
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
};

export { StudentCards };
