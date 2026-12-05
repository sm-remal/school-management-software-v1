import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DashboardSummary } from "../types/dashboard.types";
import { dashboardBranchOptions, defaultDashboardBranch } from "../client/dashboard-branches";
import { DashboardHome } from "./dashboard-home";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
  getDashboardSummary: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode }) => <a {...props}>{children}</a>,
}));

vi.mock("@/features/auth/client/auth-provider", () => ({ useAuth: mocks.useAuth }));

vi.mock("../client/dashboard-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../client/dashboard-api")>()),
  getDashboardSummary: mocks.getDashboardSummary,
}));

const mugda = { id: "b-mugda", code: "MUGDA", name: "Mugda Campus", isDefault: true };
const mirpur = { id: "b-mirpur", code: "MIRPUR", name: "Mirpur Campus", isDefault: false };

const emptyCards: DashboardSummary["cards"] = {
  students: null,
  employees: null,
  academics: null,
  studentAttendance: null,
  staffAttendance: null,
  pendingApprovals: null,
  absenceAlerts: null,
  upcomingHolidays: null,
  notices: null,
};

const branchSummary = (cards: Partial<DashboardSummary["cards"]>): DashboardSummary => ({
  date: "2026-11-19",
  scope: {
    kind: "branch",
    branch: { id: mugda.id, code: mugda.code, name: mugda.name, isHeadOffice: true, status: "ACTIVE" },
  },
  cards: { ...emptyCards, ...cards },
  branches: null,
});

const renderHome = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DashboardHome />
    </QueryClientProvider>,
  );

const auth = (overrides: Record<string, unknown> = {}) => ({
  accessToken: "token",
  assignedBranches: [mugda],
  globalPermissionCodes: [],
  permissionCodes: ["dashboard.read", "attendance.read"],
  ...overrides,
});

describe("dashboard branch choice", () => {
  it("offers All branches only with organization-wide dashboard access", () => {
    expect(dashboardBranchOptions([mugda, mirpur], ["dashboard.read"]).map((option) => option.label)).toEqual([
      "All branches",
      "Mugda Campus",
      "Mirpur Campus",
    ]);
    expect(dashboardBranchOptions([mugda], []).map((option) => option.value)).toEqual(["b-mugda"]);
  });

  it("starts Head Office users on All branches and others on their default branch", () => {
    expect(defaultDashboardBranch([mugda], ["dashboard.read"])).toBe("all");
    expect(defaultDashboardBranch([mirpur, mugda], [])).toBe("b-mugda");
    expect(defaultDashboardBranch([], [])).toBeNull();
  });
});

describe("DashboardHome", () => {
  beforeEach(() => {
    mocks.useAuth.mockReset();
    mocks.getDashboardSummary.mockReset();
  });

  it("shows only the cards the server returns", async () => {
    mocks.useAuth.mockReturnValue(auth());
    mocks.getDashboardSummary.mockResolvedValue({
      success: true,
      message: "",
      data: branchSummary({
        studentAttendance: {
          isHoliday: false,
          holidays: [],
          enrolled: 40,
          present: 30,
          late: 2,
          absent: 3,
          leave: 1,
          unmarked: 4,
          percentage: 91.4,
          sections: 3,
          sectionsMarked: 2,
        },
        absenceAlerts: { minStreak: 3, belowPercent: 75, students: 2, absentStreak: 1, lowAttendance: 1 },
      }),
    });
    renderHome();

    expect(await screen.findByText("Student attendance today")).toBeInTheDocument();
    expect(screen.getByText("91.4%")).toBeInTheDocument();
    expect(screen.getByText(/2 of 3 sections marked/)).toBeInTheDocument();
    expect(screen.getByText("Absence alerts")).toBeInTheDocument();
    expect(screen.queryByText("Staff attendance today")).not.toBeInTheDocument();
    expect(screen.queryByText("Active students")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Branch")).not.toBeInTheDocument();
    expect(mocks.getDashboardSummary).toHaveBeenCalledWith("b-mugda", "token");
  });

  it("shows the fee, exam and payroll cards", async () => {
    mocks.useAuth.mockReturnValue(auth({ permissionCodes: ["dashboard.read", "fees.read", "fees.collect"] }));
    mocks.getDashboardSummary.mockResolvedValue({
      success: true,
      message: "",
      data: branchSummary({
        fees: {
          todayAmount: 12500.5,
          todayReceipts: 3,
          monthAmount: 125000,
          due: 48000,
          dueStudents: 12,
          overdue: 9000,
        },
        exams: {
          ongoing: 1,
          resultPending: 2,
          marksPending: 1,
          upcomingDays: 14,
          upcoming: [
            {
              examId: "x1",
              branchId: mugda.id,
              branchName: mugda.name,
              name: "2nd Tutorial",
              className: "Class 5",
              startDate: "2026-12-15",
            },
          ],
        },
        payroll: {
          branches: [
            {
              branchId: mugda.id,
              branchName: mugda.name,
              run: { periodYear: 2026, periodMonth: 11, status: "APPROVED", totalNet: 250000, employeeCount: 11, paid: 4 },
            },
          ],
        },
      }),
    });
    renderHome();

    expect(await screen.findByText("৳ 12,500.5")).toBeInTheDocument();
    expect(screen.getByText(/৳ 1,25,000 this month/)).toBeInTheDocument();
    expect(screen.getByText("৳ 48,000")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open fees" })).toHaveAttribute("href", "/fee-collection");
    expect(screen.getByText("2nd Tutorial · Class 5")).toBeInTheDocument();
    expect(screen.getByText("15 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText(/November 2026/)).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText(/paid 4 of 11/)).toBeInTheDocument();
  });

  it("shows the accounts card with cash, bank, this month and drafts", async () => {
    mocks.useAuth.mockReturnValue(auth({ permissionCodes: ["dashboard.read", "accounting.read"] }));
    const figures = {
      fiscalYear: "2026",
      cash: 49900,
      bank: 125000.5,
      monthIncome: 30000,
      monthExpense: 100,
      draftVouchers: 2,
    };
    mocks.getDashboardSummary.mockResolvedValue({
      success: true,
      message: "",
      data: branchSummary({
        accounts: {
          branches: [{ branchId: mugda.id, branchName: mugda.name, ...figures }],
          totals: { cash: 49900, bank: 125000.5, monthIncome: 30000, monthExpense: 100, draftVouchers: 2 },
        },
      }),
    });
    renderHome();

    expect(await screen.findByText("৳ 49,900")).toBeInTheDocument();
    expect(screen.getByText("৳ 1,25,000.5")).toBeInTheDocument();
    expect(screen.getByText("৳ 30,000")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /2 draft voucher\(s\) waiting/ })).toHaveAttribute("href", "/vouchers");
    expect(screen.getByRole("link", { name: "Open accounting reports" })).toHaveAttribute("href", "/accounting-reports");
  });

  it("says when no fiscal year covers today", async () => {
    mocks.useAuth.mockReturnValue(auth({ permissionCodes: ["dashboard.read", "accounting.read"] }));
    mocks.getDashboardSummary.mockResolvedValue({
      success: true,
      message: "",
      data: branchSummary({
        accounts: {
          branches: [
            {
              branchId: mugda.id,
              branchName: mugda.name,
              fiscalYear: null,
              cash: null,
              bank: null,
              monthIncome: null,
              monthExpense: null,
              draftVouchers: 0,
            },
          ],
          totals: { cash: 0, bank: 0, monthIncome: 0, monthExpense: 0, draftVouchers: 0 },
        },
      }),
    });
    renderHome();

    expect(await screen.findByText(/No fiscal year covers today/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add one under Fiscal years" })).toHaveAttribute("href", "/accounts");
  });

  it("lists recent notices with their branch and type", async () => {
    mocks.useAuth.mockReturnValue(auth({ permissionCodes: ["dashboard.read", "notices.read"] }));
    mocks.getDashboardSummary.mockResolvedValue({
      success: true,
      message: "",
      data: branchSummary({
        notices: {
          items: [
            {
              id: "n1",
              branch: null,
              type: "EXAM",
              title: "Half-yearly exam routine",
              isPinned: true,
              isUrgent: true,
              publishOn: "2026-11-20",
              hasFile: true,
            },
          ],
        },
      }),
    });
    renderHome();

    expect(await screen.findByText("Recent notices")).toBeInTheDocument();
    expect(screen.getByText("Half-yearly exam routine")).toBeInTheDocument();
    expect(screen.getByText(/Exam · All branches · 20 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
  });

  it("loads the organization-wide view and switches to one branch", async () => {
    mocks.useAuth.mockReturnValue(
      auth({ assignedBranches: [mugda, mirpur], globalPermissionCodes: ["dashboard.read"] }),
    );
    mocks.getDashboardSummary.mockImplementation(async (branchId: string) => ({
      success: true,
      message: "",
      data:
        branchId === "all"
          ? {
              date: "2026-11-19",
              scope: { kind: "all", branchCount: 2 },
              cards: { ...emptyCards, students: { active: 200 } },
              branches: [
                {
                  branch: { id: mugda.id, code: mugda.code, name: mugda.name, isHeadOffice: true },
                  students: 120,
                  teachers: null,
                  staff: null,
                  studentAttendance: null,
                  staffAttendance: null,
                  pendingApprovals: null,
                  absenceAlerts: null,
                },
              ],
            }
          : branchSummary({ students: { active: 80 } }),
    }));
    renderHome();

    expect(await screen.findByText("Branch comparison")).toBeInTheDocument();
    expect(screen.getByText("All 2 branches · 19 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Branch"), { target: { value: "b-mirpur" } });
    await waitFor(() => expect(mocks.getDashboardSummary).toHaveBeenCalledWith("b-mirpur", "token"));
    expect(await screen.findByText("80")).toBeInTheDocument();
    expect(screen.queryByText("Branch comparison")).not.toBeInTheDocument();
  });

  it("explains when the role has no dashboard access", () => {
    mocks.useAuth.mockReturnValue(auth({ permissionCodes: ["attendance.read"] }));
    renderHome();

    expect(screen.getByText("No dashboard access")).toBeInTheDocument();
    expect(mocks.getDashboardSummary).not.toHaveBeenCalled();
  });

  it("explains when no card applies to the role", async () => {
    mocks.useAuth.mockReturnValue(auth());
    mocks.getDashboardSummary.mockResolvedValue({ success: true, message: "", data: branchSummary({}) });
    renderHome();

    expect(await screen.findByText("Nothing to show yet")).toBeInTheDocument();
  });
});
