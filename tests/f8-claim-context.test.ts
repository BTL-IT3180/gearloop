import { describe, expect, it } from "vitest";
import { missingClaimReports } from "@/features/disputes/ClaimContext";
import { formatLocalDay } from "@/lib/format";

describe("bối cảnh phân xử F8", () => {
  it.each([
    { phases: [], expected: ["nhận đồ", "trả đồ"] },
    { phases: ["PICKUP"], expected: ["trả đồ"] },
    { phases: ["RETURN"], expected: ["nhận đồ"] },
    { phases: ["RETURN", "PICKUP"], expected: [] },
    { phases: ["PICKUP", "PICKUP"], expected: ["trả đồ"] },
  ])("chỉ nêu giai đoạn thiếu khi có $phases", ({ phases, expected }) => {
    expect(missingClaimReports(phases.map((phase) => ({ phase })))).toEqual(expected);
  });

  it("hiển thị ngày mở theo giờ Việt Nam qua ranh giới nửa đêm", () => {
    expect(formatLocalDay("2026-12-21T17:00:00.000Z")).toBe("22/12/2026");
    expect(formatLocalDay("2026-12-21T16:59:59.000Z")).toBe("21/12/2026");
  });
});
