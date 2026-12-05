import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RecordHistory } from "./record-history";

const mocks = vi.hoisted(() => ({ getRecordHistory: vi.fn() }));

vi.mock("./audit-log-api", () => ({ getRecordHistory: mocks.getRecordHistory }));

describe("RecordHistory", () => {
  it("loads a student's history only when asked, and shows details on click", async () => {
    mocks.getRecordHistory.mockResolvedValue({
      data: [
        {
          id: "a1",
          createdAt: "2026-12-02T10:45:51.000Z",
          branchId: "b1",
          branchName: "Mugda",
          actorId: "u1",
          actorName: "Admin",
          action: "STUDENT_ENROLLMENT_UPDATED",
          module: "students",
          entityType: "Student",
          entityId: "s1",
          outcome: "SUCCESS",
          requestId: null,
          ipAddress: null,
          userAgent: null,
          beforeData: { rollNumber: "7" },
          afterData: { rollNumber: "9" },
        },
      ],
      meta: { total: 1, totalPages: 1 },
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RecordHistory accessToken="token" id="s1" kind="STUDENT" />
      </QueryClientProvider>,
    );

    expect(mocks.getRecordHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show history" }));
    expect(await screen.findByText("Student enrollment updated")).toBeInTheDocument();
    expect(mocks.getRecordHistory).toHaveBeenCalledWith("STUDENT", "s1", 1, "token");

    fireEvent.click(screen.getByText("Student enrollment updated"));
    expect(screen.getByText("rollNumber")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
  });
});
