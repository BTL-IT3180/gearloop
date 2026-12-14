import { describe, expect, it } from "vitest";
import {
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_REASON_MIN_LENGTH,
  parseAdminModerationReason,
  parseAdminUserId,
  validateModerationReasonClient,
} from "../src/lib/validation/admin-user";

describe("admin user moderation validation", () => {
  it("parses valid positive integer user ids and rejects invalid values", () => {
    expect(parseAdminUserId(4)).toBe(4);
    expect(parseAdminUserId(" 12 ")).toBe(12);

    for (const badId of ["0", "-1", "abc", "2147483648", 0, 1.5, null, undefined]) {
      expect(() => parseAdminUserId(badId)).toThrow(
        expect.objectContaining({ code: "ERR-USR-005", status: 400 }),
      );
    }
  });

  it("enforces mandatory admin reason >= 10 chars and <= 500 chars with ERR-USR-023", () => {
    expect(parseAdminModerationReason({ reason: "  Vi phạm quy định giao nhận  " })).toBe(
      "Vi phạm quy định giao nhận",
    );
    expect(
      parseAdminModerationReason({ reason: "a".repeat(ADMIN_REASON_MIN_LENGTH) }),
    ).toBe("a".repeat(ADMIN_REASON_MIN_LENGTH));
    expect(
      parseAdminModerationReason({ reason: "a".repeat(ADMIN_REASON_MAX_LENGTH) }),
    ).toBe("a".repeat(ADMIN_REASON_MAX_LENGTH));

    for (const invalidPayload of [
      null,
      undefined,
      {},
      { reason: "" },
      { reason: "          " },
      { reason: "   ngắn   " },
      { reason: "a".repeat(ADMIN_REASON_MIN_LENGTH - 1) },
      { reason: "a".repeat(ADMIN_REASON_MAX_LENGTH + 1) },
      { reason: 1234567890 },
    ]) {
      expect(() => parseAdminModerationReason(invalidPayload)).toThrow(
        expect.objectContaining({ code: "ERR-USR-023", status: 400 }),
      );
    }
  });

  it("returns friendly client messages for invalid reasons", () => {
    expect(validateModerationReasonClient("   ")).toContain("Vui lòng nhập lý do");
    expect(validateModerationReasonClient("Quá ngắn")).toContain("ít nhất 10 ký tự");
    expect(
      validateModerationReasonClient("x".repeat(ADMIN_REASON_MAX_LENGTH + 1)),
    ).toContain("không được vượt quá 500 ký tự");
    expect(validateModerationReasonClient("Tài khoản cố tình hủy đơn nhiều lần")).toBeNull();
  });
});
