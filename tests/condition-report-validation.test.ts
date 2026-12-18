import { describe, expect, it } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import {
  detectConditionPhotoFormat,
  getCapturedAtError,
  isValidConditionPhotoUrl,
  MAX_CONDITION_PHOTO_BYTES,
  parseCapturedAt,
  parseConditionReportInput,
  validateConditionPhotoFile,
  validateConditionReportDraft,
} from "../src/lib/validation/condition-report";

const NOW = new Date("2030-07-10T10:00:00.000Z");
const VALID_CAPTURE = "2030-07-10T09:55:00.000Z";
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);

const TEMPLATE = [
  { id: 1, label: "Cảm biến không bụi", required: true },
  { id: 2, label: "Tình trạng vỏ ngoài", required: true },
] as const;

describe("condition-report pure validation", () => {
  it("nhận diện đúng magic bytes JPEG và PNG", () => {
    expect(detectConditionPhotoFormat(JPEG_BYTES)).toBe("jpg");
    expect(detectConditionPhotoFormat(PNG_BYTES)).toBe("png");
    expect(detectConditionPhotoFormat(new Uint8Array([0x47, 0x49, 0x46]))).toBeNull();
  });

  it("chỉ nhận URL ảnh do hệ thống lưu, chặn URL ngoài và protocol nguy hiểm", () => {
    const uploaded = "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111";
    expect(isValidConditionPhotoUrl(`${uploaded}.jpg`)).toBe(true);
    expect(isValidConditionPhotoUrl(`${uploaded}.png`)).toBe(true);
    // URL ngoài có thể bị tráo nội dung sau khi ký biên bản và bỏ qua kiểm tra của luồng tải ảnh.
    expect(isValidConditionPhotoUrl("https://example.com/photo.png")).toBe(false);
    expect(isValidConditionPhotoUrl("http://localhost:3000/img.jpg")).toBe(false);
    expect(isValidConditionPhotoUrl("/images/demo/sony-a7iii.jpg")).toBe(false);
    expect(isValidConditionPhotoUrl("/api/uploads/condition-photos/a.jpg")).toBe(false);
    expect(isValidConditionPhotoUrl(`${uploaded}.gif`)).toBe(false);
    expect(isValidConditionPhotoUrl("data:image/png;base64,abc")).toBe(false);
    expect(isValidConditionPhotoUrl("javascript:alert(1)")).toBe(false);
    expect(isValidConditionPhotoUrl("//evil.example/a.png")).toBe(false);
    expect(isValidConditionPhotoUrl("   ")).toBe(false);
  });

  it("parseCapturedAt chấp nhận ISO hợp lệ và từ chối thiếu/tương lai xa", () => {
    expect(parseCapturedAt(VALID_CAPTURE, NOW)).toBe("2030-07-10T09:55:00.000Z");
    expect(() => parseCapturedAt("", NOW)).toThrow();
    expect(() => parseCapturedAt("2030-07-10", NOW)).toThrow();
    expect(() => parseCapturedAt("2030-07-10T10:20:00.000Z", NOW)).toThrow();
  });

  it("validateConditionPhotoFile chặn sai MIME, giả mạo magic bytes, rỗng, >5MB và thiếu dấu thời gian (AC-010-06)", () => {
    expect(
      validateConditionPhotoFile({
        size: JPEG_BYTES.length,
        type: "image/jpeg",
        bytes: JPEG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toEqual({
      format: "jpg",
      mimeType: "image/jpeg",
      capturedAt: VALID_CAPTURE,
    });

    expect(
      validateConditionPhotoFile({
        size: PNG_BYTES.length,
        type: "image/png",
        bytes: PNG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toEqual({
      format: "png",
      mimeType: "image/png",
      capturedAt: VALID_CAPTURE,
    });

    expect(() =>
      validateConditionPhotoFile({
        size: 0,
        type: "image/png",
        bytes: new Uint8Array(),
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow();

    expect(() =>
      validateConditionPhotoFile({
        size: MAX_CONDITION_PHOTO_BYTES + 1,
        type: "image/png",
        bytes: PNG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow();

    // E4-F3-T1 (#281): PNG đổi tên thành JPG vẫn nhận theo chữ ký nhị phân thật
    expect(
      validateConditionPhotoFile({
        size: PNG_BYTES.length,
        type: "image/jpeg",
        bytes: PNG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toEqual({
      format: "png",
      mimeType: "image/png",
      capturedAt: VALID_CAPTURE,
    });

    // Tệp giả chữ ký nhị phân bị từ chối
    expect(() =>
      validateConditionPhotoFile({
        size: 4,
        type: "image/jpeg",
        bytes: new Uint8Array([0x47, 0x49, 0x46, 0x38]),
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow();

    expect(() =>
      validateConditionPhotoFile({
        size: JPEG_BYTES.length,
        type: "image/webp",
        bytes: JPEG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow();

    expect(() =>
      validateConditionPhotoFile({
        size: JPEG_BYTES.length,
        type: "image/jpeg",
        bytes: JPEG_BYTES,
        capturedAt: "",
        now: NOW,
      }),
    ).toThrow();
  });

  it("parseConditionReportInput hợp lệ và từ chối thiếu mục/thiếu ảnh/NOT_OK thiếu ghi chú bằng ERR-USR-013", () => {
    const parsed = parseConditionReportInput(
      {
        capturedAt: VALID_CAPTURE,
        note: "  Kiểm tra đủ phụ kiện  ",
        entries: [
          {
            checklistItemId: 2,
            state: "NOT_OK",
            note: "Trầy nhẹ cạnh dưới",
            photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
          },
          {
            checklistItemId: 1,
            state: "OK",
          },
        ],
      },
      TEMPLATE,
      NOW,
    );

    expect(parsed.photoCount).toBe(1);
    expect(parsed.notOkCount).toBe(1);
    expect(parsed.entries.map((entry) => entry.checklistItemId)).toEqual([1, 2]);

    // Thiếu mục checklist
    expect(() =>
      parseConditionReportInput(
        {
          capturedAt: VALID_CAPTURE,
          entries: [
            {
              checklistItemId: 1,
              state: "OK",
              photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
            },
          ],
        },
        TEMPLATE,
        NOW,
      ),
    ).toThrow(expect.objectContaining({ code: "ERR-USR-013", message: errorMessage("ERR-USR-013") }));

    // Không có ảnh nào
    expect(() =>
      parseConditionReportInput(
        {
          capturedAt: VALID_CAPTURE,
          entries: [
            { checklistItemId: 1, state: "OK" },
            { checklistItemId: 2, state: "OK" },
          ],
        },
        TEMPLATE,
        NOW,
      ),
    ).toThrow(expect.objectContaining({ code: "ERR-USR-013" }));

    // NOT_OK nhưng thiếu ghi chú giải trình
    expect(() =>
      parseConditionReportInput(
        {
          capturedAt: VALID_CAPTURE,
          entries: [
            {
              checklistItemId: 1,
              state: "OK",
              photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.jpg",
            },
            { checklistItemId: 2, state: "NOT_OK", note: "   " },
          ],
        },
        TEMPLATE,
        NOW,
      ),
    ).toThrow(expect.objectContaining({ code: "ERR-USR-013" }));

    // Quá 10 ảnh
    const elevenTemplate = Array.from({ length: 11 }, (_, index) => ({
      id: index + 1,
      label: `Mục ${index + 1}`,
      required: true,
    }));
    expect(() =>
      parseConditionReportInput(
        {
          capturedAt: VALID_CAPTURE,
          entries: elevenTemplate.map((item) => ({
            checklistItemId: item.id,
            state: "OK",
            photoUrl: `/api/uploads/condition-photos/11111111-1111-1111-1111-${String(item.id).padStart(12, "0")}.jpg`,
          })),
        },
        elevenTemplate,
        NOW,
      ),
    ).toThrow(expect.objectContaining({ code: "ERR-USR-013" }));
  });

  it("getCapturedAtError và validateConditionPhotoFile trả thông điệp cụ thể cho từng loại lỗi", () => {
    expect(getCapturedAtError(VALID_CAPTURE, NOW)).toBeNull();
    expect(getCapturedAtError("", NOW)).toBe("Vui lòng chọn thời điểm chụp ảnh thực tế.");
    expect(getCapturedAtError("2030-07-10", NOW)).toBe("Thời điểm chụp ảnh thực tế không đúng định dạng.");
    expect(getCapturedAtError("2030-07-10T10:20:00.000Z", NOW)).toBe(
      "Thời điểm chụp ảnh không được vượt quá hiện tại quá 10 phút.",
    );

    expect(() =>
      validateConditionPhotoFile({
        size: 0,
        type: "image/png",
        bytes: new Uint8Array(),
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow(expect.objectContaining({ message: expect.stringContaining("Tệp ảnh rỗng") }));

    expect(() =>
      validateConditionPhotoFile({
        size: MAX_CONDITION_PHOTO_BYTES + 1,
        type: "image/png",
        bytes: PNG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow(expect.objectContaining({ message: expect.stringContaining("≤ 5MB") }));

    expect(() =>
      validateConditionPhotoFile({
        size: JPEG_BYTES.length,
        type: "image/webp",
        bytes: JPEG_BYTES,
        capturedAt: VALID_CAPTURE,
        now: NOW,
      }),
    ).toThrow(expect.objectContaining({ message: expect.stringContaining("JPG hoặc PNG") }));

    expect(() =>
      validateConditionPhotoFile({
        size: JPEG_BYTES.length,
        type: "image/jpeg",
        bytes: JPEG_BYTES,
        capturedAt: "2030-07-10T10:20:00.000Z",
        now: NOW,
      }),
    ).toThrow(expect.objectContaining({ message: expect.stringContaining("10 phút") }));
  });

  it("validateConditionReportDraft trả lỗi chi tiết theo từng ô và tổng hợp rõ ràng", () => {
    const invalidDraft = validateConditionReportDraft(
      {
        capturedAt: "2030-07-10T10:20:00.000Z",
        entries: [
          { checklistItemId: 1, state: "", photoUrl: "https://example.com/photo.jpg" },
          { checklistItemId: 2, state: "NOT_OK", note: "   " },
        ],
      },
      TEMPLATE,
      NOW,
    );

    expect(invalidDraft.valid).toBe(false);
    expect(invalidDraft.capturedAtError).toContain("10 phút");
    expect(invalidDraft.entryErrors[1]?.state).toContain("OK");
    expect(invalidDraft.entryErrors[1]?.photoUrl).toContain("chỉ dùng ảnh đã tải lên hệ thống");
    expect(invalidDraft.entryErrors[2]?.note).toContain("Bắt buộc nhập mô tả");
    expect(invalidDraft.photosError).toContain("tối thiểu 1 ảnh");
    expect(invalidDraft.summaryMessages.length).toBeGreaterThanOrEqual(4);

    const validDraft = validateConditionReportDraft(
      {
        capturedAt: VALID_CAPTURE,
        entries: [
          {
            checklistItemId: 1,
            state: "OK",
            photoUrl: "/api/uploads/condition-photos/11111111-1111-1111-1111-111111111111.png",
          },
          { checklistItemId: 2, state: "NOT_OK", note: "Trầy nhẹ cạnh dưới" },
        ],
      },
      TEMPLATE,
      NOW,
    );

    expect(validDraft.valid).toBe(true);
    expect(validDraft.entryErrors).toEqual({});
    expect(validDraft.summaryMessages).toEqual([]);
  });
});
