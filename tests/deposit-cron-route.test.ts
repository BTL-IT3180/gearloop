import { beforeEach, describe, expect, it, vi } from "vitest";

const { settleDueDeposits } = vi.hoisted(() => ({
  settleDueDeposits: vi.fn(),
}));

vi.mock("../src/server/services/deposit-history.service", () => ({
  settleDueDeposits,
}));

import { GET } from "../src/app/api/cron/deposits/route";

const context = { params: Promise.resolve({}) };

describe("deposit settlement cron route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("fails closed when the cron secret is missing or too short", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const missing = await GET(new Request("http://localhost/api/cron/deposits"), context);
    expect(missing.status).toBe(500);
    expect(await missing.json()).toMatchObject({ code: "ERR-SYS-001" });

    vi.stubEnv("CRON_SECRET", "weak");
    const weak = await GET(new Request("http://localhost/api/cron/deposits"), context);
    expect(weak.status).toBe(500);
    expect(await weak.json()).toMatchObject({ code: "ERR-SYS-001" });
    expect(settleDueDeposits).not.toHaveBeenCalled();
  });

  it("requires the bearer token and invokes settlement for an authorized cron", async () => {
    vi.stubEnv("CRON_SECRET", "a".repeat(32));
    const unauthorized = await GET(new Request("http://localhost/api/cron/deposits"), context);
    expect(unauthorized.status).toBe(401);
    expect(await unauthorized.json()).toMatchObject({ code: "ERR-SYS-003" });
    expect(settleDueDeposits).not.toHaveBeenCalled();

    vi.mocked(settleDueDeposits).mockResolvedValue({
      examinedCount: 2,
      settledCount: 1,
    });
    const authorized = await GET(new Request("http://localhost/api/cron/deposits", {
      headers: { authorization: `Bearer ${"a".repeat(32)}` },
    }), context);
    expect(authorized.status).toBe(200);
    expect(await authorized.json()).toEqual({
      data: { examinedCount: 2, settledCount: 1 },
    });
    expect(settleDueDeposits).toHaveBeenCalledOnce();
  });
});
