import { describe, expect, it } from "vitest";
import { auditStatusLabel } from "@/features/admin/moderation-copy";

describe("Vietnamese admin audit status labels", () => {
  it("renders both transitions from the damage-claim lifecycle", () => {
    const label = (status: string) => auditStatusLabel("DamageClaim", status);
    expect([label("OPEN"), label("UNDER_REVIEW")]).toEqual([
      "Chờ xem xét",
      "Đang xem xét",
    ]);
    expect([label("UNDER_REVIEW"), label("RESOLVED")]).toEqual([
      "Đang xem xét",
      "Đã phân xử",
    ]);
  });

  it("does not treat unknown entities or statuses as booking transitions", () => {
    expect(auditStatusLabel("Unknown", "APPROVED")).toBe("Trạng thái khác");
    expect(auditStatusLabel("DamageClaim", "APPROVED")).toBe("Trạng thái khác");
    expect(auditStatusLabel("User", "LOCKED")).toBe("Bị tạm khóa");
  });
});
