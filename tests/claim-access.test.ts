import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/navigation")>(),
  notFound: () => { throw new Error("not-found"); },
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
}));

import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import DisputesPage from "../src/app/(app)/disputes/page";
import DisputePage from "../src/app/(app)/disputes/[id]/page";
import { POST } from "../src/app/api/admin/claims/[id]/resolve/route";
import { POST as POST_CLAIM } from "../src/app/api/claims/route";

const params = Promise.resolve({ id: "1" });
const decision = JSON.stringify({
  amountAwardedVnd: 0, deductPercent: 0, reason: "Đã đối chiếu cả hai biên bản.",
});

describe("claim settlement access", () => {
  it.each([
    { role: "OWNER", status: 403, code: "ERR-USR-008", pageError: "not-found" },
    { role: "RENTER", status: 403, code: "ERR-USR-008", pageError: "not-found" },
    { role: null, status: 401, code: "ERR-SYS-003", pageError: "redirect:/login" },
  ] as const)("blocks $role from the queue, detail and settlement endpoint", async ({ role, status, code, pageError }) => {
    const actor: CurrentUser | null = role ? { id: 1, role, email: null, name: null } : null;
    vi.mocked(getCurrentUser).mockResolvedValue(actor);

    await expect(DisputesPage()).rejects.toThrow(pageError);
    await expect(DisputePage({ params })).rejects.toThrow(pageError);

    for (const body of [decision, "{"]) {
      const response = await POST(new Request("http://localhost/api/admin/claims/1/resolve", {
        method: "POST", headers: { "Content-Type": "application/json" }, body,
      }), { params });
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code });
    }
  });

  it("labels the requested amount when server-side validation rejects zero", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 1, role: "OWNER", email: null, name: null,
    });
    const response = await POST_CLAIM(new Request("http://localhost/api/claims", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingId: 1,
        conditionReportEntryId: 1,
        amountRequestedVnd: 0,
        reason: "Vết xước mới",
      }),
    }), { params });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "ERR-USR-005",
      error: expect.stringContaining("Số tiền yêu cầu"),
    });
  });
});

describe("claim opening access", () => {
  it.each([
    { role: "ADMIN", status: 403, code: "ERR-USR-008" },
    { role: null, status: 401, code: "ERR-SYS-003" },
  ] as const)("rejects $role before parsing the request", async ({ role, status, code }) => {
    vi.mocked(getCurrentUser).mockResolvedValue(role ? { id: 1, role, email: null, name: null } : null);
    const response = await POST_CLAIM(new Request("http://localhost/api/claims", { method: "POST", body: "{" }), { params });
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });
});
