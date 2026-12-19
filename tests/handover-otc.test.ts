import { describe, expect, it } from "vitest";
import {
  getHandoverOtcError,
  HANDOVER_OTC_LENGTH,
  normalizeHandoverOtcCode,
  parseHandoverIdempotencyKey,
  validateConditionReportDraft,
} from "../src/lib/validation/condition-report";
import { AppError } from "../src/server/errors";
import {
  buildHandoverOtcIssueDetail,
  computeHandoverRequestFingerprint,
  extractHandoverAuditMetadata,
  generateHandoverOtcPair,
  HANDOVER_OTC_ISSUE_ACTION,
  hashHandoverOtcCode,
  verifyHandoverOtcHash,
} from "../src/server/utils/handover-otc";

describe("handover OTC utilities & validation (E4-F4-T4 #290)", () => {
  it("sinh cặp mã OTC nhận/trả hợp lệ và luôn khác nhau giữa 2 giai đoạn", () => {
    for (let i = 0; i < 20; i += 1) {
      const pair = generateHandoverOtcPair();
      expect(pair.pickupCode).toHaveLength(HANDOVER_OTC_LENGTH);
      expect(pair.returnCode).toHaveLength(HANDOVER_OTC_LENGTH);
      expect(pair.pickupCode).not.toBe(pair.returnCode);
      expect(normalizeHandoverOtcCode(pair.pickupCode)).toBe(pair.pickupCode);
      expect(normalizeHandoverOtcCode(pair.returnCode)).toBe(pair.returnCode);
    }
  });

  it("chuẩn hóa mã OTC nhập có khoảng trắng/gạch nối và từ chối mã sai định dạng", () => {
    expect(normalizeHandoverOtcCode(" ab2-k9m ")).toBe("AB2K9M");
    expect(normalizeHandoverOtcCode("AB2 K9M")).toBe("AB2K9M");
    expect(normalizeHandoverOtcCode("")).toBeNull();
    expect(normalizeHandoverOtcCode("12345")).toBeNull();
    expect(normalizeHandoverOtcCode("1234567")).toBeNull();
    expect(normalizeHandoverOtcCode("AB2@9M")).toBeNull();
    expect(normalizeHandoverOtcCode(null)).toBeNull();

    expect(getHandoverOtcError("")).toContain("6 ký tự");
    expect(getHandoverOtcError("ABC")).toContain("6 ký tự");
    expect(getHandoverOtcError("ab2-k9m")).toBeNull();
  });

  it("hash OTC tách biệt theo bookingId và phase (PICKUP vs RETURN)", () => {
    const pickupHashBooking1 = hashHandoverOtcCode(1, "PICKUP", "AB2K9M");
    const returnHashBooking1 = hashHandoverOtcCode(1, "RETURN", "AB2K9M");
    const pickupHashBooking2 = hashHandoverOtcCode(2, "PICKUP", "AB2K9M");

    expect(verifyHandoverOtcHash(pickupHashBooking1, pickupHashBooking1)).toBe(true);
    expect(verifyHandoverOtcHash(pickupHashBooking1, returnHashBooking1)).toBe(false);
    expect(verifyHandoverOtcHash(pickupHashBooking1, pickupHashBooking2)).toBe(false);
    expect(verifyHandoverOtcHash(pickupHashBooking1, "invalid-hex")).toBe(false);
  });

  it("kiểm tra parseHandoverIdempotencyKey hợp lệ và từ chối ký tự không hợp lệ", () => {
    expect(parseHandoverIdempotencyKey(undefined)).toBeNull();
    expect(parseHandoverIdempotencyKey(null)).toBeNull();
    expect(parseHandoverIdempotencyKey("   ")).toBeNull();
    expect(parseHandoverIdempotencyKey("  req-uuid:123_abc.1  ")).toBe("req-uuid:123_abc.1");

    expect(() => parseHandoverIdempotencyKey(123)).toThrow(AppError);
    expect(() => parseHandoverIdempotencyKey("bad key with space")).toThrow(AppError);
    expect(() => parseHandoverIdempotencyKey("a".repeat(129))).toThrow(AppError);
  });

  it("extractHandoverAuditMetadata đọc đúng cặp OTC đã cấp và thời điểm xác nhận UTC", () => {
    const issuedAt = new Date("2030-07-10T08:00:00.000Z");
    const detail = buildHandoverOtcIssueDetail({
      bookingId: 42,
      itemId: 7,
      issuedAt,
      pair: { pickupCode: "AA22BB", returnCode: "CC33DD" },
    });

    const pickupHash = hashHandoverOtcCode(42, "PICKUP", "AA22BB");
    const metadata = extractHandoverAuditMetadata([
      {
        action: "booking.pickup",
        createdAt: new Date("2030-07-10T09:30:00.000Z"),
        detail: {
          capturedAt: "2030-07-10T09:20:00.000Z",
          confirmedAt: "2030-07-10T09:30:00.000Z",
          otcCodeHash: pickupHash,
          otcUsedAt: "2030-07-10T09:30:00.000Z",
          idempotencyKey: "idem-pickup-1",
          requestFingerprint: "abcd",
        },
      },
      {
        action: HANDOVER_OTC_ISSUE_ACTION,
        createdAt: issuedAt,
        detail,
      },
    ]);

    expect(metadata.issuedOtc?.pickup.code).toBe("AA22BB");
    expect(metadata.issuedOtc?.return.code).toBe("CC33DD");
    expect(metadata.issuedOtc?.pickup.issuedAt).toBe("2030-07-10T08:00:00.000Z");
    expect(metadata.pickup?.otcUsedAt).toBe("2030-07-10T09:30:00.000Z");
    expect(metadata.pickup?.idempotencyKey).toBe("idem-pickup-1");
    expect(metadata.return).toBeNull();
  });

  it("computeHandoverRequestFingerprint ổn định cho cùng payload và thay đổi khi sửa nội dung", () => {
    const base = {
      bookingId: 10,
      phase: "PICKUP" as const,
      otcCodeHash: hashHandoverOtcCode(10, "PICKUP", "AA22BB"),
      capturedAt: "2030-07-10T09:20:00.000Z",
      note: "Nguyên vẹn",
      entries: [
        {
          checklistItemId: 1,
          labelSnapshot: "Cảm biến",
          requiredSnapshot: true,
          state: "OK" as const,
          note: null,
          photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
        },
      ],
    };

    const fp1 = computeHandoverRequestFingerprint(base);
    const fp2 = computeHandoverRequestFingerprint({ ...base });
    const fpMutated = computeHandoverRequestFingerprint({ ...base, note: "Sửa ghi chú" });

    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fpMutated);
  });

  it("validateConditionReportDraft báo lỗi khi truyền otcCode trống hoặc sai định dạng", () => {
    const template = [{ id: 1, label: "Cảm biến", required: true }];
    const now = new Date("2030-07-10T09:30:00.000Z");

    const missingOtc = validateConditionReportDraft(
      {
        otcCode: "",
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: [
          {
            checklistItemId: 1,
            state: "OK",
            photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
          },
        ],
      },
      template,
      now,
    );
    expect(missingOtc.valid).toBe(false);
    expect(missingOtc.otcCodeError).toBeDefined();

    const validDraft = validateConditionReportDraft(
      {
        otcCode: "AB2K9M",
        capturedAt: "2030-07-10T09:20:00.000Z",
        entries: [
          {
            checklistItemId: 1,
            state: "OK",
            photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
          },
        ],
      },
      template,
      now,
    );
    expect(validDraft.valid).toBe(true);
    expect(validDraft.otcCodeError).toBeUndefined();
  });
});
