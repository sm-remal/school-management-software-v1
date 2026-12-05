const queryKeys = Object.freeze({
  api: (resource: string, ...parameters: readonly unknown[]) => ["api", resource, ...parameters] as const,
  auth: {
    session: () => ["auth", "session"] as const,
  },
  branches: {
    list: () => ["branches", "list"] as const,
  },
  academicYears: {
    list: (branchId: string) => ["academic-years", "list", branchId] as const,
  },
  classes: { list: (branchId: string) => ["classes", "list", branchId] as const },
  sections: {
    list: (branchId: string, academicYearId: string, classId: string) =>
      ["sections", "list", branchId, academicYearId, classId] as const,
  },
  subjects: { list: (branchId: string) => ["subjects", "list", branchId] as const },
  classSubjects: {
    list: (branchId: string, academicYearId: string, classId: string) =>
      ["class-subjects", "list", branchId, academicYearId, classId] as const,
  },
  shifts: { list: (branchId: string) => ["shifts", "list", branchId] as const },
  groupStreams: { list: () => ["group-streams", "list"] as const },
  mediums: { list: () => ["mediums", "list"] as const },
  departments: { list: (branchId: string) => ["departments", "list", branchId] as const },
  designations: { list: (branchId: string) => ["designations", "list", branchId] as const },
  teacherAssignments: {
    list: (branchId: string, sectionId: string) =>
      ["teacher-assignments", "list", branchId, sectionId] as const,
    teachers: (branchId: string) => ["teacher-assignments", "teachers", branchId] as const,
  },
  periods: { list: (branchId: string) => ["periods", "list", branchId] as const },
  classRoutines: {
    section: (branchId: string, sectionId: string) =>
      ["class-routines", branchId, "section", sectionId] as const,
    teacher: (branchId: string, employeeId: string, academicYearId: string) =>
      ["class-routines", branchId, "teacher", employeeId, academicYearId] as const,
    all: (branchId: string) => ["class-routines", branchId] as const,
    workingDays: () => ["class-routines", "working-days"] as const,
    substitutes: (branchId: string, date: string) =>
      ["class-routines", branchId, "substitutes", date] as const,
    substituteTeachers: (branchId: string, date: string, routineId: string) =>
      ["class-routines", branchId, "substitutes", date, "teachers", routineId] as const,
  },
  admissions: {
    all: (branchId: string) => ["admissions", branchId] as const,
    list: (branchId: string, params: Readonly<Record<string, unknown>>) =>
      ["admissions", branchId, "list", params] as const,
    detail: (branchId: string, admissionId: string) =>
      ["admissions", branchId, "detail", admissionId] as const,
  },
  students: {
    all: (branchId: string) => ["students", branchId] as const,
    list: (branchId: string, params: Readonly<Record<string, unknown>>) =>
      ["students", branchId, "list", params] as const,
    detail: (branchId: string, studentId: string) =>
      ["students", branchId, "detail", studentId] as const,
  },
  users: {
    all: () => ["users"] as const,
    list: (params: Readonly<Record<string, unknown>>) => ["users", "list", params] as const,
    detail: (userId: string) => ["users", "detail", userId] as const,
    roles: () => ["users", "roles"] as const,
    linkableEmployees: (branchId: string) => ["users", "linkable-employees", branchId] as const,
  },
  roles: {
    all: () => ["roles"] as const,
    list: () => ["roles", "list"] as const,
    permissions: () => ["roles", "permissions"] as const,
  },
  holidays: {
    all: () => ["holidays"] as const,
    year: (year: number) => ["holidays", "year", year] as const,
    check: (date: string) => ["holidays", "check", date] as const,
  },
  attendance: {
    sheet: (branchId: string, sectionId: string, date: string) =>
      ["attendance", branchId, "sheet", sectionId, date] as const,
    monthly: (branchId: string, sectionId: string, month: string) =>
      ["attendance", branchId, "monthly", sectionId, month] as const,
    alerts: (branchId: string, filters: Readonly<Record<string, unknown>>) =>
      ["attendance", branchId, "alerts", filters] as const,
    student: (branchId: string, studentId: string, academicYearId: string | null) =>
      ["attendance", branchId, "student", studentId, academicYearId] as const,
  },
  leave: {
    root: () => ["leave"] as const,
    types: () => ["leave-types"] as const,
    requests: (branchId: string, year: number, status: string) =>
      ["leave", branchId, "requests", year, status] as const,
    balances: (branchId: string, year: number) => ["leave", branchId, "balances", year] as const,
    preview: (branchId: string, employeeId: string, fromDate: string, toDate: string) =>
      ["leave", branchId, "preview", employeeId, fromDate, toDate] as const,
  },
  studentLeave: {
    root: () => ["student-leave"] as const,
    requests: (branchId: string, year: number, status: string) =>
      ["student-leave", branchId, "requests", year, status] as const,
    students: (branchId: string, search: string) => ["student-leave", branchId, "students", search] as const,
    sections: (branchId: string) => ["student-leave", branchId, "sections"] as const,
    sectionStudents: (branchId: string, sectionId: string) =>
      ["student-leave", branchId, "section-students", sectionId] as const,
    preview: (branchId: string, studentId: string, fromDate: string, toDate: string) =>
      ["student-leave", branchId, "preview", studentId, fromDate, toDate] as const,
  },
  academicContent: {
    root: () => ["academic-content"] as const,
    options: (branchId: string) => ["academic-content", branchId, "options"] as const,
    syllabi: (branchId: string, filters: Readonly<Record<string, string>>) =>
      ["academic-content", branchId, "syllabi", filters] as const,
    classNotes: (branchId: string, filters: Readonly<Record<string, string>>) =>
      ["academic-content", branchId, "class-notes", filters] as const,
  },
  staffAttendance: {
    all: (branchId: string) => ["staff-attendance", branchId] as const,
    sheet: (branchId: string, date: string) => ["staff-attendance", branchId, "sheet", date] as const,
    monthly: (branchId: string, month: string) => ["staff-attendance", branchId, "monthly", month] as const,
  },
  employees: {
    all: (branchId: string) => ["employees", "list", branchId] as const,
    list: (branchId: string, params: Readonly<Record<string, unknown>>) =>
      ["employees", "list", branchId, params] as const,
  },
  exams: {
    root: (branchId: string) => ["exams", branchId] as const,
    semesters: (branchId: string, academicYearId: string) =>
      ["exams", branchId, "semesters", academicYearId] as const,
    types: (branchId: string) => ["exams", branchId, "types"] as const,
    // Organization-wide, so not under a branch.
    gradingScales: () => ["exams", "grading-scales"] as const,
    subjects: (branchId: string, examId: string) => ["exams", branchId, "subjects", examId] as const,
    list: (branchId: string, filters: Readonly<Record<string, string>>) =>
      ["exams", branchId, "list", filters] as const,
  },
  studentSubjects: {
    options: (branchId: string) => ["student-subjects", branchId, "options"] as const,
    section: (branchId: string, sectionId: string) => ["student-subjects", branchId, sectionId] as const,
  },
  organization: {
    profile: () => ["organization", "profile"] as const,
  },
  annualResults: {
    sheet: (branchId: string, academicYearId: string, classId: string) =>
      ["annual-results", branchId, academicYearId, classId] as const,
  },
  fees: {
    all: () => ["fees"] as const,
    heads: () => ["fees", "heads"] as const,
    list: (date: string) => ["fees", "list", date] as const,
    history: (className: string) => ["fees", "history", className] as const,
  },
  feeDiscounts: {
    all: (branchId: string) => ["fee-discounts", branchId] as const,
    list: (branchId: string, status: string) => ["fee-discounts", branchId, "list", status] as const,
    students: (branchId: string, search: string) => ["fee-discounts", branchId, "students", search] as const,
    preview: (branchId: string, studentId: string) => ["fee-discounts", branchId, "preview", studentId] as const,
  },
  feeInvoices: {
    all: (branchId: string) => ["fee-invoices", branchId] as const,
    setup: (branchId: string) => ["fee-invoices", branchId, "setup"] as const,
    list: (branchId: string, filter: string) => ["fee-invoices", branchId, "list", filter] as const,
    detail: (branchId: string, invoiceId: string) => ["fee-invoices", branchId, "detail", invoiceId] as const,
  },
  feePayments: {
    all: (branchId: string) => ["fee-payments", branchId] as const,
    dues: (branchId: string, studentId: string) => ["fee-payments", branchId, "dues", studentId] as const,
    list: (branchId: string, filter: string) => ["fee-payments", branchId, "list", filter] as const,
  },
  promotions: {
    all: (branchId: string) => ["promotions", branchId] as const,
    plan: (branchId: string, fromYearId: string, toYearId: string) =>
      ["promotions", branchId, "plan", fromYearId, toYearId] as const,
    preview: (branchId: string, options: string) => ["promotions", branchId, "preview", options] as const,
  },
  examDues: {
    admitCards: (branchId: string, examId: string) => ["exam-dues", branchId, "admit-cards", examId] as const,
  },
  feeReports: {
    report: (kind: string, target: string, filter: string) => ["fee-reports", kind, target, filter] as const,
  },
  // Organization-wide, so not under a branch.
  salarySetup: {
    all: () => ["salary-setup"] as const,
    components: () => ["salary-setup", "components"] as const,
    payScales: () => ["salary-setup", "pay-scales"] as const,
    payScale: (structureId: string, date: string) => ["salary-setup", "pay-scale", structureId, date] as const,
  },
  employeeSalaries: {
    all: (branchId: string) => ["employee-salaries", branchId] as const,
    overview: (branchId: string, date: string) => ["employee-salaries", branchId, "overview", date] as const,
    employee: (branchId: string, employeeId: string, date: string) =>
      ["employee-salaries", branchId, "employee", employeeId, date] as const,
    payslips: (branchId: string, employeeId: string) =>
      ["employee-salaries", branchId, "payslips", employeeId] as const,
  },
  salaryAdvances: {
    all: (branchId: string) => ["salary-advances", branchId] as const,
    list: (branchId: string, status: string) => ["salary-advances", branchId, "list", status] as const,
    detail: (branchId: string, advanceId: string) => ["salary-advances", branchId, "detail", advanceId] as const,
  },
  payrollRuns: {
    all: (branchId: string) => ["payroll-runs", branchId] as const,
    list: (branchId: string) => ["payroll-runs", branchId, "list"] as const,
    month: (branchId: string, month: string) => ["payroll-runs", branchId, "month", month] as const,
    // Every branch's payroll waiting for Head Office.
    submitted: () => ["payroll-runs", "submitted"] as const,
  },
  salaryPayments: {
    // A branch's approved payrolls with what is still to pay.
    list: (branchId: string) => ["salary-payments", branchId, "list"] as const,
  },
  transfers: {
    all: (branchId: string) => ["transfers", branchId] as const,
    search: (branchId: string, text: string) => ["transfers", branchId, "search", text] as const,
    check: (branchId: string, studentId: string) => ["transfers", branchId, "check", studentId] as const,
    list: (branchId: string, direction: string) => ["transfers", branchId, "list", direction] as const,
    certificates: (branchId: string) => ["transfers", branchId, "certificates"] as const,
  },
  certificates: {
    all: (branchId: string) => ["certificates", branchId] as const,
    search: (branchId: string, text: string) => ["certificates", branchId, "search", text] as const,
    check: (branchId: string, studentId: string) => ["certificates", branchId, "check", studentId] as const,
    list: (branchId: string) => ["certificates", branchId, "list"] as const,
  },
  me: {
    employee: () => ["me", "employee"] as const,
    leave: (year: number) => ["me", "leave", year] as const,
    preview: (fromDate: string, toDate: string) => ["me", "leave-preview", fromDate, toDate] as const,
    routine: () => ["me", "routine"] as const,
  },
  auditLogs: {
    options: () => ["audit-logs", "options"] as const,
    history: (kind: string, id: string, page: number) => ["audit-logs", "history", kind, id, page] as const,
    // `filters` is the applied filter object.
    list: (filters: Readonly<Record<string, string>>, page: number) => ["audit-logs", "list", filters, page] as const,
  },
  idCards: {
    all: (branchId: string) => ["id-cards", branchId] as const,
    students: (branchId: string, academicYearId: string, classId: string, sectionId: string) =>
      ["id-cards", branchId, "students", academicYearId, classId, sectionId] as const,
    employees: (branchId: string) => ["id-cards", branchId, "employees"] as const,
  },
  accounting: {
    all: (branchId: string) => ["accounting", branchId] as const,
    accounts: (branchId: string) => ["accounting", branchId, "accounts"] as const,
    fiscalYears: (branchId: string) => ["accounting", branchId, "fiscal-years"] as const,
    openings: (branchId: string, fiscalYearId: string) => ["accounting", branchId, "openings", fiscalYearId] as const,
    carryForward: (branchId: string, fiscalYearId: string, surplusAccountId: string) =>
      ["accounting", branchId, "carry-forward", fiscalYearId, surplusAccountId] as const,
  },
  vouchers: {
    all: (branchId: string) => ["vouchers", branchId] as const,
    // `filters` is the list filter as JSON.
    list: (branchId: string, filters: string) => ["vouchers", branchId, "list", filters] as const,
    detail: (branchId: string, voucherId: string) => ["vouchers", branchId, "detail", voucherId] as const,
  },
  accountingReports: {
    // `request` is the report request as JSON.
    report: (request: string) => ["accounting-reports", request] as const,
  },
  sms: {
    all: () => ["sms"] as const,
    templates: () => ["sms", "templates"] as const,
    status: (branchId: string) => ["sms", "status", branchId] as const,
    // `filters` is the log filter as JSON.
    log: (branchId: string, filters: string) => ["sms", "log", branchId, filters] as const,
  },
  payrollReports: {
    // `request` is the report request as JSON.
    report: (request: string) => ["payroll-reports", request] as const,
  },
  conduct: {
    overview: (branchId: string, semesterId: string) => ["conduct", branchId, semesterId] as const,
    sheet: (branchId: string, semesterId: string, sectionId: string) =>
      ["conduct", branchId, semesterId, sectionId] as const,
  },
  results: {
    exam: (branchId: string, examId: string) => ["results", branchId, examId] as const,
    tabulation: (branchId: string, examId: string) => ["results", branchId, examId, "tabulation"] as const,
  },
  marks: {
    overview: (branchId: string, examId: string) => ["marks", branchId, examId] as const,
    sheet: (branchId: string, examId: string, sectionId: string, subjectId: string) =>
      ["marks", branchId, examId, sectionId, subjectId] as const,
  },
  notices: {
    root: () => ["notices"] as const,
    list: (branchId: string, filters: Readonly<Record<string, string>>) =>
      ["notices", branchId, "list", filters] as const,
  },
  dashboard: {
    // branchId "all" is the organization-wide view.
    summary: (branchId: string) => ["dashboard", "summary", branchId] as const,
  },
});

export { queryKeys };
