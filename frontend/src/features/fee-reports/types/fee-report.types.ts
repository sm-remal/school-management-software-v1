// Fee reports (Phase 8 step 6). The server does every sum; these helpers turn
// the reports into tables for the screen, the CSV file and the printed page.
import type { PaymentMethod } from "@/features/fee-payments/types/fee-payment.types";
import { methodLabels } from "@/features/fee-payments/types/fee-payment.types";
import { taka } from "@/features/fees/types/fee.types";
import type { Cell, Table } from "@/features/results/types/result-report.types";

type ReportBranch = Readonly<{ id: string; name: string; code: string; organizationName: string }>;

type DuesRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  bills: number;
  oldestMonth: string | null;
  due: number;
  overdue: number;
}>;

type DuesReport = Readonly<{
  branch: ReportBranch;
  today: string;
  upToMonth: string | null;
  rows: readonly DuesRow[];
  byClass: readonly Readonly<{ className: string; students: number; due: number; overdue: number }>[];
  totals: Readonly<{ students: number; bills: number; due: number; overdue: number }>;
}>;

type MethodAmounts = Readonly<Partial<Record<PaymentMethod, number>>>;

type CollectionReport = Readonly<{
  branches: readonly ReportBranch[];
  allBranches: boolean;
  from: string;
  to: string;
  totals: Readonly<{
    received: Readonly<{ count: number; amount: number }>;
    refunded: Readonly<{ count: number; amount: number }>;
    net: number;
    receivedByMethod: MethodAmounts;
    refundedByMethod: MethodAmounts;
  }>;
  days: readonly Readonly<{
    date: string;
    receivedByMethod: MethodAmounts;
    received: number;
    refunded: number;
    net: number;
  }>[];
  byClass: readonly Readonly<{ className: string; received: number; refunded: number; net: number }>[];
  byCollector: readonly Readonly<{ name: string; count: number; received: number }>[];
  byBranch: readonly Readonly<{ branchId: string; branchName: string; received: number; refunded: number; net: number }>[];
}>;

type LedgerKind = "BILL" | "FINE" | "FINE_WAIVED" | "BILL_CANCELLED" | "PAYMENT" | "PAYMENT_REVERSED" | "REFUND";

type Ledger = Readonly<{
  branch: ReportBranch;
  student: Readonly<{
    id: string;
    name: string;
    studentNumber: string;
    className: string | null;
    sectionName: string | null;
    rollNumber: string | null;
  }>;
  years: readonly Readonly<{ id: string; name: string; isCurrent: boolean }>[];
  period: Readonly<{ academicYearId: string; name: string; from: string; to: string }> | null;
  opening: number;
  entries: readonly Readonly<{
    date: string;
    at: string;
    kind: LedgerKind;
    reference: string;
    description: string;
    debit: number;
    credit: number;
    balance: number | null;
  }>[];
  totals: Readonly<{ debit: number; credit: number }>;
  closing: number;
}>;

type MonthlyFigures = Readonly<{
  bills: number;
  cancelled: number;
  fee: number;
  discount: number;
  fine: number;
  net: number;
  paid: number;
  due: number;
  rate: number | null;
}>;

type MonthlySummary = Readonly<{
  branches: readonly ReportBranch[];
  allBranches: boolean;
  month: string;
  byClass: readonly (MonthlyFigures & Readonly<{ className: string }>)[];
  byBranch: readonly (MonthlyFigures & Readonly<{ branchId: string; branchName: string }>)[];
  byHead: readonly Readonly<{ head: string; amount: number; discount: number; net: number }>[];
  totals: MonthlyFigures;
}>;

// A printable report: heading lines (organization, branch, then the rest),
// tables, a CSV file name and the signature boxes.
type PrintableReport = Readonly<{
  heading: readonly string[];
  tables: readonly Table[];
  fileName: string;
  signatures: readonly string[];
}>;

const accountsSignatures = ["Prepared by", "Accounts", "Head of institution"] as const;

const money = (value: number): string => taka(value);
const rate = (value: number | null): string => (value === null ? "—" : `${value.toFixed(1)}%`);
const fileName = (...parts: string[]): string => `${parts.join("-")}.csv`.replace(/[\s/\\]+/g, "_");
const branchLine = (branches: readonly ReportBranch[], allBranches: boolean): string =>
  allBranches ? "All branches" : branches.map((branch) => branch.name).join(", ");

const methodsIn = (...amounts: readonly MethodAmounts[]): PaymentMethod[] =>
  (Object.keys(methodLabels) as PaymentMethod[]).filter((method) =>
    amounts.some((entry) => entry[method] !== undefined),
  );

const duesReport = (report: DuesReport): PrintableReport => {
  const rows: Cell[][] = report.rows.map((row) => [
    row.className ?? "No class",
    row.sectionName,
    row.rollNumber,
    row.name,
    row.studentNumber,
    row.guardianName,
    row.guardianPhone,
    row.bills,
    row.oldestMonth,
    money(row.due),
    money(row.overdue),
  ]);
  rows.push([
    "Total",
    null,
    null,
    `${report.totals.students} student(s)`,
    null,
    null,
    null,
    report.totals.bills,
    null,
    money(report.totals.due),
    money(report.totals.overdue),
  ]);
  return {
    heading: [
      report.branch.organizationName,
      report.branch.name,
      "Fee dues list",
      `As on ${report.today}${report.upToMonth ? ` · bills up to ${report.upToMonth}` : ""}`,
    ],
    tables: [
      {
        title: "Students with dues",
        columns: [
          "Class",
          "Section",
          "Roll",
          "Student",
          "Student ID",
          "Guardian",
          "Phone",
          "Bills",
          "Oldest month",
          "Due",
          "Overdue",
        ],
        rows,
        note: "Overdue is money on bills whose due date has passed. Amounts are in taka.",
      },
      {
        title: "By class",
        columns: ["Class", "Students", "Due", "Overdue"],
        rows: [
          ...report.byClass.map((row) => [row.className, row.students, money(row.due), money(row.overdue)]),
          ["Total", report.totals.students, money(report.totals.due), money(report.totals.overdue)],
        ],
      },
    ],
    fileName: fileName("dues", report.branch.code, report.today),
    signatures: accountsSignatures,
  };
};

// ------------------------------------------------------------ dues by age

type AgeBucket = "notDue" | "days1to30" | "days31to60" | "days61to90" | "over90";
type AgeAmounts = Readonly<Record<AgeBucket, number>>;

type AgingRow = Readonly<{
  studentId: string;
  name: string;
  studentNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  amounts: AgeAmounts;
  total: number;
  oldestDays: number | null;
}>;

type AgingReport = Readonly<{
  branch: ReportBranch;
  today: string;
  sort: "oldest" | "class";
  rows: readonly AgingRow[];
  byClass: readonly Readonly<{ className: string; students: number; amounts: AgeAmounts; total: number }>[];
  totals: Readonly<{ students: number; amounts: AgeAmounts; total: number }>;
}>;

const ageBuckets: readonly AgeBucket[] = ["notDue", "days1to30", "days31to60", "days61to90", "over90"];

const ageLabels: Readonly<Record<AgeBucket, string>> = {
  notDue: "Not due yet",
  days1to30: "1–30 days",
  days31to60: "31–60 days",
  days61to90: "61–90 days",
  over90: "Over 90 days",
};

// A band amount, blank when nothing is in it so the table stays readable.
const bandCell = (value: number): string => (value === 0 ? "" : money(value));

const agingReport = (report: AgingReport): PrintableReport => {
  const bandColumns = ageBuckets.map((bucket) => ageLabels[bucket]);
  const studentRows: Cell[][] = report.rows.map((row) => [
    row.className ?? "No class",
    row.sectionName,
    row.rollNumber,
    row.name,
    row.studentNumber,
    row.guardianPhone,
    ...ageBuckets.map((bucket) => bandCell(row.amounts[bucket])),
    money(row.total),
    row.oldestDays === null ? "—" : row.oldestDays,
  ]);
  studentRows.push([
    "Total",
    null,
    null,
    `${report.totals.students} student(s)`,
    null,
    null,
    ...ageBuckets.map((bucket) => money(report.totals.amounts[bucket])),
    money(report.totals.total),
    null,
  ]);
  return {
    heading: [
      report.branch.organizationName,
      report.branch.name,
      "Fee dues by age",
      `As on ${report.today} · ${report.sort === "oldest" ? "oldest dues first" : "by class and roll"}`,
    ],
    tables: [
      {
        title: "By class",
        columns: ["Class", "Students", ...bandColumns, "Total"],
        rows: [
          ...report.byClass.map((row) => [
            row.className,
            row.students,
            ...ageBuckets.map((bucket) => money(row.amounts[bucket])),
            money(row.total),
          ]),
          [
            "Total",
            report.totals.students,
            ...ageBuckets.map((bucket) => money(report.totals.amounts[bucket])),
            money(report.totals.total),
          ],
        ],
      },
      {
        title: "Students with dues",
        columns: ["Class", "Section", "Roll", "Student", "Student ID", "Phone", ...bandColumns, "Total", "Oldest (days)"],
        rows: studentRows,
        note: "Age is counted from each bill's due date (from its issue day when it has none), in Bangladesh time. \"Oldest\" is how many days the oldest overdue bill is past its due date. Amounts are in taka.",
      },
    ],
    fileName: fileName("dues-by-age", report.branch.code, report.today),
    signatures: accountsSignatures,
  };
};

const collectionReport = (report: CollectionReport): PrintableReport => {
  const methods = methodsIn(report.totals.receivedByMethod);
  const refundMethods = methodsIn(report.totals.refundedByMethod);
  const dayRows: Cell[][] = report.days.map((day) => [
    day.date,
    ...methods.map((method) => money(day.receivedByMethod[method] ?? 0)),
    money(day.received),
    money(day.refunded),
    money(day.net),
  ]);
  dayRows.push([
    "Total",
    ...methods.map((method) => money(report.totals.receivedByMethod[method] ?? 0)),
    money(report.totals.received.amount),
    money(report.totals.refunded.amount),
    money(report.totals.net),
  ]);
  const tables: Table[] = [
    {
      title: "Summary",
      columns: ["", "Receipts", "Amount"],
      rows: [
        ["Received", report.totals.received.count, money(report.totals.received.amount)],
        ["Refunded", report.totals.refunded.count, money(report.totals.refunded.amount)],
        ["Net", null, money(report.totals.net)],
        ...methods.map((method): Cell[] => [
          `Received by ${methodLabels[method]}`,
          null,
          money(report.totals.receivedByMethod[method] ?? 0),
        ]),
        ...refundMethods.map((method): Cell[] => [
          `Refunded by ${methodLabels[method]}`,
          null,
          money(report.totals.refundedByMethod[method] ?? 0),
        ]),
      ],
      note: "Reversed receipts (wrong entries) are not counted. A refund counts on the day the money went back.",
    },
    {
      title: "By day",
      columns: ["Date", ...methods.map((method) => methodLabels[method]), "Received", "Refunded", "Net"],
      rows: dayRows,
    },
    {
      title: "By class",
      columns: ["Class", "Received", "Refunded", "Net"],
      rows: report.byClass.map((row) => [row.className, money(row.received), money(row.refunded), money(row.net)]),
    },
    {
      title: "By person who took the money",
      columns: ["Received by", "Receipts", "Amount"],
      rows: report.byCollector.map((row) => [row.name, row.count, money(row.received)]),
    },
  ];
  if (report.allBranches) {
    tables.splice(1, 0, {
      title: "By branch",
      columns: ["Branch", "Received", "Refunded", "Net"],
      rows: report.byBranch.map((row) => [row.branchName, money(row.received), money(row.refunded), money(row.net)]),
    });
  }
  const scope = branchLine(report.branches, report.allBranches);
  return {
    heading: [
      report.branches[0]?.organizationName ?? "",
      scope,
      "Fee collection report",
      report.from === report.to ? report.from : `${report.from} to ${report.to}`,
    ],
    tables,
    fileName: fileName("collection", report.allBranches ? "all" : (report.branches[0]?.code ?? ""), report.from, report.to),
    signatures: accountsSignatures,
  };
};

const ledgerKindLabels: Readonly<Record<LedgerKind, string>> = {
  BILL: "Bill",
  FINE: "Fine",
  FINE_WAIVED: "Fine waived",
  BILL_CANCELLED: "Bill cancelled",
  PAYMENT: "Payment",
  PAYMENT_REVERSED: "Payment (reversed, not counted)",
  REFUND: "Refund",
};

const ledgerReport = (ledger: Ledger): PrintableReport => {
  const student = ledger.student;
  const rows: Cell[][] = [];
  if (ledger.period) rows.push([ledger.period.from, "Brought forward", null, null, null, null, money(ledger.opening)]);
  for (const entry of ledger.entries) {
    rows.push([
      entry.date,
      ledgerKindLabels[entry.kind],
      entry.reference,
      entry.description,
      entry.debit ? money(entry.debit) : null,
      entry.credit ? money(entry.credit) : null,
      entry.balance === null ? "—" : money(entry.balance),
    ]);
  }
  rows.push(["", "Total", null, null, money(ledger.totals.debit), money(ledger.totals.credit), money(ledger.closing)]);
  const where = [student.className, student.sectionName ? `section ${student.sectionName}` : null, student.rollNumber ? `roll ${student.rollNumber}` : null]
    .filter(Boolean)
    .join(", ");
  return {
    heading: [
      ledger.branch.organizationName,
      ledger.branch.name,
      "Student fee ledger",
      `${student.name} (${student.studentNumber})${where ? ` · ${where}` : ""}`,
      ledger.period ? `${ledger.period.name}: ${ledger.period.from} to ${ledger.period.to}` : "All years",
    ],
    tables: [
      {
        title: "Ledger",
        columns: ["Date", "Entry", "Bill / receipt", "Details", "Charged", "Paid / credited", "Balance"],
        rows,
        note: `Balance due: ${money(ledger.closing)} taka. A reversed payment was a wrong entry and does not count.`,
      },
    ],
    fileName: fileName("ledger", student.studentNumber, ledger.period?.name ?? "all"),
    signatures: accountsSignatures,
  };
};

const figureCells = (row: MonthlyFigures): Cell[] => [
  row.bills,
  row.cancelled,
  money(row.fee),
  money(row.discount),
  money(row.fine),
  money(row.net),
  money(row.paid),
  money(row.due),
  rate(row.rate),
];
const figureColumns = ["Bills", "Cancelled", "Fee", "Discount", "Fine", "Net", "Paid", "Due", "Paid %"];

const monthlyReport = (summary: MonthlySummary): PrintableReport => {
  const tables: Table[] = [
    {
      title: "By class",
      columns: ["Class", ...figureColumns],
      rows: [
        ...summary.byClass.map((row) => [row.className, ...figureCells(row)]),
        ["Total", ...figureCells(summary.totals)],
      ],
      note: "Monthly bills of the month and one-time bills due in it. Paid is what has been paid on these bills so far.",
    },
    {
      title: "By fee head (billed)",
      columns: ["Fee head", "Fee", "Discount", "Net"],
      rows: summary.byHead.map((row) => [row.head, money(row.amount), money(row.discount), money(row.net)]),
      note: "What was billed under each head, without fines. Money is paid against whole bills, so it is not split by head.",
    },
  ];
  if (summary.allBranches) {
    tables.splice(1, 0, {
      title: "By branch",
      columns: ["Branch", ...figureColumns],
      rows: summary.byBranch.map((row) => [row.branchName, ...figureCells(row)]),
    });
  }
  return {
    heading: [
      summary.branches[0]?.organizationName ?? "",
      branchLine(summary.branches, summary.allBranches),
      "Monthly fee summary",
      summary.month,
    ],
    tables,
    fileName: fileName("monthly", summary.allBranches ? "all" : (summary.branches[0]?.code ?? ""), summary.month),
    signatures: accountsSignatures,
  };
};

export type {
  AgeAmounts,
  AgeBucket,
  AgingReport,
  AgingRow,
  CollectionReport,
  DuesReport,
  DuesRow,
  Ledger,
  LedgerKind,
  MonthlySummary,
  PrintableReport,
  ReportBranch,
};
export { ageBuckets, ageLabels, agingReport, collectionReport, duesReport, ledgerKindLabels, ledgerReport, monthlyReport };
