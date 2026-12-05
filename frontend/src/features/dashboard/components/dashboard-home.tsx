"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/client/auth-provider";
import { queryKeys } from "@/lib/client/query-keys";
import { ApiError } from "@/lib/shared/api-error";
import { getDashboardSummary } from "../client/dashboard-api";
import { dashboardBranchOptions, defaultDashboardBranch } from "../client/dashboard-branches";
import {
  type DashboardBranchRow,
  type DashboardCards,
  type DashboardSummary,
  monthName,
  payrollStatusLabels,
  takaText,
  type UpcomingHoliday,
} from "../types/dashboard.types";

const selectClassName =
  "block h-10 w-full min-w-48 border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50";

const messageOf = (error: unknown): string =>
  error instanceof ApiError ? error.message : "The dashboard could not be loaded. Please try again.";

const percentText = (value: number | null): string => (value === null ? "—" : `${value}%`);
const numberText = (value: number | null): string => (value === null ? "—" : value.toLocaleString("en-US"));

const dateLabel = (value: string): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${value}T00:00:00.000Z`),
  );

const Card = ({
  title,
  children,
  href,
  linkLabel,
}: Readonly<{ title: string; children: ReactNode; href?: string | null; linkLabel?: string }>) => (
  <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
    <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
    <div className="flex-1">{children}</div>
    {href ? (
      <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" href={href}>
        {linkLabel ?? "Open"}
      </Link>
    ) : null}
  </section>
);

const BigNumber = ({ value, caption }: Readonly<{ value: string; caption?: string }>) => (
  <p className="space-x-2">
    <span className="font-heading text-3xl font-semibold tracking-tight text-foreground">{value}</span>
    {caption ? <span className="text-sm text-muted-foreground">{caption}</span> : null}
  </p>
);

const Breakdown = ({ rows }: Readonly<{ rows: readonly (readonly [string, string])[] }>) => (
  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
    {rows.map(([label, value]) => (
      <div className="flex justify-between gap-2" key={label}>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-medium tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);

const HolidayNote = ({ holidays }: Readonly<{ holidays: readonly string[] }>) => (
  <p className="mb-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
    Holiday today: {holidays.join(", ")}
  </p>
);

const audienceText = (holiday: UpcomingHoliday): string => {
  const audiences = [
    holiday.appliesToStudents ? "students" : null,
    holiday.appliesToTeachers ? "teachers" : null,
    holiday.appliesToStaff ? "staff" : null,
  ].filter((value): value is string => value !== null);
  return audiences.length === 3 ? "Everyone" : `Only ${audiences.join(", ")}`;
};

const noticeTypeLabels: Readonly<Record<string, string>> = {
  GENERAL: "General",
  EXAM: "Exam",
  HOLIDAY: "Holiday",
  FEE_DEADLINE: "Fee deadline",
  ACADEMIC: "Academic news",
  EVENT: "Event",
};

type CardLinks =Readonly<{ can: (permission: string) => boolean }>;

const SummaryCards = ({
  cards,
  can,
  scopeIsAll,
}: Readonly<{ cards: DashboardCards; scopeIsAll: boolean }> & CardLinks) => {
  const { students, employees, academics, studentAttendance, staffAttendance, pendingApprovals } = cards;
  const { absenceAlerts, upcomingHolidays, notices } = cards;
  const fees = cards.fees ?? null;
  const exams = cards.exams ?? null;
  const payroll = cards.payroll ?? null;
  const accounts = cards.accounts ?? null;

  return (
    <div className="space-y-4">
      {students || employees || academics ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {students ? (
            <Card href="/students" linkLabel="View students" title="Active students">
              <BigNumber value={numberText(students.active)} />
            </Card>
          ) : null}
          {employees ? (
            <Card href="/employees" linkLabel="View employees" title="Active employees">
              <BigNumber value={numberText(employees.total)} />
              <Breakdown
                rows={[
                  ["Teachers", numberText(employees.teachers)],
                  ["Staff", numberText(employees.staff)],
                ]}
              />
            </Card>
          ) : null}
          {academics ? (
            <Card href="/classes" linkLabel="View classes" title="Classes and sections">
              <BigNumber caption="classes" value={numberText(academics.classes)} />
              <p className="mt-1 text-sm text-muted-foreground">
                {numberText(academics.sections)} sections in the current academic year
              </p>
            </Card>
          ) : null}
        </div>
      ) : null}

      {fees || exams || payroll ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {fees ? (
            <Card href={can("fees.collect") ? "/fee-collection" : "/fee-reports"} linkLabel="Open fees" title="Fees">
              <BigNumber caption="collected today" value={takaText(fees.todayAmount)} />
              <p className="mt-1 text-sm text-muted-foreground">
                {numberText(fees.todayReceipts)} receipt(s) today · {takaText(fees.monthAmount)} this month
              </p>
              <Breakdown
                rows={[
                  ["Total due", takaText(fees.due)],
                  ["Overdue", takaText(fees.overdue)],
                  ["Students with dues", numberText(fees.dueStudents)],
                ]}
              />
            </Card>
          ) : null}
          {exams ? (
            <Card href="/exams" linkLabel="Open exams" title="Exams">
              <BigNumber caption="running now" value={numberText(exams.ongoing)} />
              <Breakdown
                rows={[
                  ["Marks not locked", numberText(exams.marksPending)],
                  ["Results to publish", numberText(exams.resultPending)],
                ]}
              />
              <p className="mt-3 text-sm font-medium">Starting in the next {exams.upcomingDays} days</p>
              {exams.upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-sm">
                  {exams.upcoming.map((exam) => (
                    <li className="flex justify-between gap-2" key={exam.examId}>
                      <span>
                        {exam.name} · {exam.className}
                        {scopeIsAll ? <span className="text-muted-foreground"> · {exam.branchName}</span> : null}
                      </span>
                      <span className="whitespace-nowrap text-muted-foreground">{dateLabel(exam.startDate)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
          {payroll ? (
            <Card href="/payroll-runs" linkLabel="Open monthly payroll" title="Payroll">
              <ul className="space-y-3 text-sm">
                {payroll.branches.map(({ branchId, branchName, run }) => (
                  <li key={branchId}>
                    {payroll.branches.length > 1 ? <span className="block font-medium">{branchName}</span> : null}
                    {run ? (
                      <>
                        <span className="block">
                          {monthName(run.periodYear, run.periodMonth)}:{" "}
                          <span className="font-medium">{payrollStatusLabels[run.status] ?? run.status}</span>
                        </span>
                        <span className="block text-muted-foreground">
                          {takaText(run.totalNet)} net · paid {numberText(run.paid)} of {numberText(run.employeeCount)}
                        </span>
                      </>
                    ) : (
                      <span className="block text-muted-foreground">No payroll yet</span>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}

      {accounts ? (
        <Card href="/accounting-reports" linkLabel="Open accounting reports" title="Accounts">
          {accounts.branches.every((entry) => entry.fiscalYear === null) ? (
            <p className="text-sm text-muted-foreground">
              No fiscal year covers today.{" "}
              <Link className="text-primary underline-offset-4 hover:underline" href="/accounts">
                Add one under Fiscal years
              </Link>
              .
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <BigNumber caption="cash in hand" value={takaText(accounts.totals.cash)} />
                <BigNumber caption="in the bank" value={takaText(accounts.totals.bank)} />
              </div>
              <Breakdown
                rows={[
                  ["Income this month", takaText(accounts.totals.monthIncome)],
                  ["Expense this month", takaText(accounts.totals.monthExpense)],
                ]}
              />
            </>
          )}
          {accounts.totals.draftVouchers > 0 ? (
            <p className="mt-3 text-sm">
              <Link className="font-medium text-primary underline-offset-4 hover:underline" href="/vouchers">
                {numberText(accounts.totals.draftVouchers)} draft voucher(s) waiting to be posted
              </Link>
            </p>
          ) : null}
          {accounts.branches.length > 1 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {accounts.branches.map((entry) => (
                <li className="flex justify-between gap-2" key={entry.branchId}>
                  <span>{entry.branchName}</span>
                  <span className="text-muted-foreground">
                    {entry.fiscalYear === null
                      ? "No fiscal year"
                      : `${takaText(entry.cash)} cash · ${takaText(entry.bank)} bank`}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      {studentAttendance || staffAttendance ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {studentAttendance ? (
            <Card href="/attendance" linkLabel="Take attendance" title="Student attendance today">
              {studentAttendance.isHoliday ? <HolidayNote holidays={studentAttendance.holidays} /> : null}
              <BigNumber caption="attendance" value={percentText(studentAttendance.percentage)} />
              <p className="mt-1 text-sm text-muted-foreground">
                {studentAttendance.sectionsMarked} of {studentAttendance.sections} sections marked ·{" "}
                {numberText(studentAttendance.enrolled)} students
              </p>
              <Breakdown
                rows={[
                  ["Present", numberText(studentAttendance.present)],
                  ["Late", numberText(studentAttendance.late)],
                  ["Absent", numberText(studentAttendance.absent)],
                  ["Leave", numberText(studentAttendance.leave)],
                  ["Not marked", numberText(studentAttendance.unmarked)],
                ]}
              />
            </Card>
          ) : null}
          {staffAttendance ? (
            <Card href="/staff-attendance" linkLabel="Take staff attendance" title="Staff attendance today">
              {staffAttendance.isHoliday ? <HolidayNote holidays={staffAttendance.holidays} /> : null}
              <BigNumber caption="attendance" value={percentText(staffAttendance.percentage)} />
              <p className="mt-1 text-sm text-muted-foreground">{numberText(staffAttendance.total)} employees</p>
              <Breakdown
                rows={[
                  ["Present", numberText(staffAttendance.present)],
                  ["Late", numberText(staffAttendance.late)],
                  ["Absent", numberText(staffAttendance.absent)],
                  ["Leave", numberText(staffAttendance.leave)],
                  ["Not marked", numberText(staffAttendance.unmarked)],
                ]}
              />
            </Card>
          ) : null}
        </div>
      ) : null}

      {pendingApprovals || absenceAlerts || upcomingHolidays ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {pendingApprovals ? (
            <Card title="Waiting for approval">
              <BigNumber caption="requests" value={numberText(pendingApprovals.total)} />
              <ul className="mt-3 space-y-1 text-sm">
                {(
                  [
                    ["Admissions", pendingApprovals.admissions, "/admissions", "admissions.read"],
                    ["Staff leave", pendingApprovals.staffLeave, "/leave", "leave.read"],
                    ["Student leave", pendingApprovals.studentLeave, "/student-leave", "student-leave.read"],
                  ] as const
                ).flatMap(([label, count, href, permission]) =>
                  count === null
                    ? []
                    : [
                        <li className="flex justify-between gap-2" key={label}>
                          {can(permission) ? (
                            <Link className="text-primary underline-offset-4 hover:underline" href={href}>
                              {label}
                            </Link>
                          ) : (
                            <span>{label}</span>
                          )}
                          <span className="font-medium tabular-nums">{numberText(count)}</span>
                        </li>,
                      ],
                )}
              </ul>
            </Card>
          ) : null}
          {absenceAlerts ? (
            <Card href="/attendance/reports" linkLabel="Open absence alerts" title="Absence alerts">
              <BigNumber caption="students" value={numberText(absenceAlerts.students)} />
              <Breakdown
                rows={[
                  [`Absent ${absenceAlerts.minStreak}+ days in a row`, numberText(absenceAlerts.absentStreak)],
                  [`Below ${absenceAlerts.belowPercent}% (30 days)`, numberText(absenceAlerts.lowAttendance)],
                ]}
              />
            </Card>
          ) : null}
          {upcomingHolidays ? (
            <Card href="/holidays" linkLabel="Open holiday calendar" title="Upcoming holidays (30 days)">
              {upcomingHolidays.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No holidays in the next 30 days apart from Fridays.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {upcomingHolidays.items.map((holiday) => (
                    <li key={holiday.holidayId}>
                      <span className="block font-medium">{holiday.title}</span>
                      <span className="text-muted-foreground">
                        {holiday.startDate === holiday.endDate
                          ? dateLabel(holiday.startDate)
                          : `${dateLabel(holiday.startDate)} – ${dateLabel(holiday.endDate)} (${holiday.days} days)`}{" "}
                        · {audienceText(holiday)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>
      ) : null}

      {notices ? (
        <Card href="/notices" linkLabel="Open notice board" title="Recent notices">
          {notices.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No notices on the board right now.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {notices.items.map((notice) => (
                <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2" key={notice.id}>
                  <span className="font-medium">
                    {notice.isPinned ? <span className="mr-2 text-xs text-muted-foreground">Pinned</span> : null}
                    {notice.isUrgent ? <span className="mr-2 text-xs text-red-700">Urgent</span> : null}
                    {notice.title}
                  </span>
                  <span className="text-muted-foreground">
                    {noticeTypeLabels[notice.type] ?? notice.type} · {notice.branch?.name ?? "All branches"}
                    {notice.publishOn ? ` · ${dateLabel(notice.publishOn)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
};

const BranchComparison = ({ rows }: Readonly<{ rows: readonly DashboardBranchRow[] }>) => (
  <section className="space-y-2">
    <h2 className="font-heading text-lg font-semibold tracking-tight">Branch comparison</h2>
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-border bg-muted/50 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-3">Branch</th>
            <th className="px-3 py-3 text-right">Students</th>
            <th className="px-3 py-3 text-right">Teachers</th>
            <th className="px-3 py-3 text-right">Staff</th>
            <th className="px-3 py-3 text-right">Student attendance</th>
            <th className="px-3 py-3 text-right">Staff attendance</th>
            <th className="px-3 py-3 text-right">Waiting for approval</th>
            <th className="px-3 py-3 text-right">Absence alerts</th>
            <th className="px-3 py-3 text-right">Fees today</th>
            <th className="px-3 py-3 text-right">Fees due</th>
            <th className="px-3 py-3">Payroll</th>
            <th className="px-3 py-3 text-right">Cash and bank</th>
            <th className="px-3 py-3 text-right">Draft vouchers</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.branch.id}>
              <td className="px-3 py-2 font-medium">
                {row.branch.name}
                {row.branch.isHeadOffice ? <span className="ml-2 text-xs text-muted-foreground">Head Office</span> : null}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.students)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.teachers)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.staff)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {row.studentAttendance ? percentText(row.studentAttendance.percentage) : "—"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {row.staffAttendance ? percentText(row.staffAttendance.percentage) : "—"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.pendingApprovals)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.absenceAlerts)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{takaText(row.feesToday)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{takaText(row.feesDue)}</td>
              <td className="px-3 py-2">
                {row.payrollStatus ? (payrollStatusLabels[row.payrollStatus] ?? row.payrollStatus) : "—"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{takaText(row.cashAndBank)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{numberText(row.draftVouchers ?? null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">
      Attendance shows today&rsquo;s percentage of marked present and late; &ldquo;—&rdquo; means nothing is marked yet
      or you do not have access to that figure for the branch.
    </p>
  </section>
);

const hasAnyCard = (cards: DashboardCards): boolean => Object.values(cards).some((card) => card !== null);

const scopeText = (summary: DashboardSummary): string =>
  summary.scope.kind === "all"
    ? `All ${summary.scope.branchCount} branches`
    : `${summary.scope.branch.name}${summary.scope.branch.isHeadOffice ? " (Head Office)" : ""}`;

const DashboardHome = () => {
  const { accessToken, assignedBranches, globalPermissionCodes, permissionCodes } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const options = dashboardBranchOptions(assignedBranches, globalPermissionCodes);
  const branchId = selected ?? defaultDashboardBranch(assignedBranches, globalPermissionCodes);
  const canRead = permissionCodes.includes("dashboard.read");

  const query = useQuery({
    enabled: canRead && branchId !== null && accessToken !== null,
    queryKey: queryKeys.dashboard.summary(branchId ?? ""),
    queryFn: () => getDashboardSummary(branchId ?? "", accessToken ?? ""),
    staleTime: 60_000,
  });

  const branchPicker =
    options.length > 1 ? (
      <label className="block space-y-1 text-sm font-medium" htmlFor="dashboard-branch">
        <span className="block">Branch</span>
        <select
          className={selectClassName}
          id="dashboard-branch"
          onChange={(event) => setSelected(event.target.value)}
          value={branchId ?? ""}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    ) : null;

  const renderBody = (): ReactNode => {
    if (!canRead) {
      return (
        <EmptyState
          description="Your role does not include dashboard access. Use the menu to open the pages you work with."
          title="No dashboard access"
        />
      );
    }
    if (!accessToken) {
      return <ErrorState description="Refresh the page and sign in again if needed." title="Session is not ready" />;
    }
    if (branchId === null) {
      return <EmptyState description="No active branch is assigned to this account." title="No branch access" />;
    }
    if (query.isPending) return <LoadingState label="Loading dashboard" />;
    if (query.isError) {
      return (
        <ErrorState
          action={
            <Button onClick={() => void query.refetch()} type="button" variant="outline">
              Try again
            </Button>
          }
          description={messageOf(query.error)}
          title="Dashboard could not be loaded"
        />
      );
    }
    const summary = query.data.data;
    if (!hasAnyCard(summary.cards)) {
      return (
        <EmptyState
          description="Your role does not include any of the modules shown here (students, attendance, leave, admissions, holidays)."
          title="Nothing to show yet"
        />
      );
    }
    return (
      <div className="space-y-6">
        <p className="text-sm text-muted-foreground">
          {scopeText(summary)} · {dateLabel(summary.date)}
        </p>
        <SummaryCards
          can={(permission) => permissionCodes.includes(permission)}
          cards={summary.cards}
          scopeIsAll={summary.scope.kind === "all"}
        />
        {summary.branches ? <BranchComparison rows={summary.branches} /> : null}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader actions={branchPicker} description="Today at a glance for your branches." title="Dashboard" />
      {renderBody()}
    </div>
  );
};

export { DashboardHome };
