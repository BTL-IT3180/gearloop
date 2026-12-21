import { describe, expect, it } from "vitest";
import {
  summarizeFieldErrors,
  validateCreateItemFields,
  validateUpdateItemFields,
  type CreateItemFormValues,
  type UpdateItemFormValues,
} from "../src/lib/validation/item";

const TODAY = "2026-12-21";

function validCreateValues(
  overrides: Partial<CreateItemFormValues> = {},
): CreateItemFormValues {
  return {
    title: "Sony A7 III",
    categoryId: "1",
    description: "Máy ảnh full-frame kèm ống kính kit.",
    condition: "Mới 98%, hoạt động ổn định.",
    pricePerDayVnd: "350000",
    replacementValueVnd: "32000000",
    depositPercent: "30",
    photoUrls: ["/images/camera.jpg"],
    availabilityRanges: [{ startDate: "2026-12-22", endDate: "2026-12-25" }],
    pickupPointIds: [1],
    ...overrides,
  };
}

function validUpdateValues(
  overrides: Partial<UpdateItemFormValues> = {},
): UpdateItemFormValues {
  return {
    title: "Sony A7 III",
    condition: "Mới 98%, hoạt động ổn định.",
    description: "Máy ảnh full-frame kèm ống kính kit.",
    replacementValueVnd: "32000000",
    depositPercent: "30",
    rateTiers: [{ minDays: "1", maxDays: "", pricePerDayVnd: "350000" }],
    photosText: "/images/camera.jpg",
    availStart: "",
    availEnd: "",
    blockStart: "",
    blockEnd: "",
    pickupPointIds: [1],
    ...overrides,
  };
}

describe("validateCreateItemFields (#434)", () => {
  it("trả về {} cho dữ liệu hợp lệ", () => {
    const errors = validateCreateItemFields(validCreateValues(), {
      requirePickupPoint: true,
      todayUtc: TODAY,
    });
    expect(errors).toEqual({});
    expect(summarizeFieldErrors(errors)).toBeNull();
  });

  it("trả về đồng thời lỗi cho mọi ô bắt buộc bị bỏ trống", () => {
    const errors = validateCreateItemFields(
      {
        title: "   ",
        categoryId: "",
        description: "",
        condition: " ",
        pricePerDayVnd: "",
        replacementValueVnd: "",
        depositPercent: "",
        photoUrls: [""],
        availabilityRanges: [{ startDate: "", endDate: "" }],
        pickupPointIds: [],
      },
      { requirePickupPoint: true, todayUtc: TODAY },
    );

    expect(Object.keys(errors).sort()).toEqual(
      [
        "availabilityRanges.0.endDate",
        "availabilityRanges.0.startDate",
        "categoryId",
        "condition",
        "depositPercent",
        "description",
        "photoUrls.0",
        "pickupPointIds",
        "pricePerDayVnd",
        "replacementValueVnd",
        "title",
      ].sort(),
    );
    expect(summarizeFieldErrors(errors)).toBe(
      "Vui lòng kiểm tra lại 11 mục đang có lỗi bên dưới.",
    );
  });

  it("giữ nguyên thông báo lỗi mức cọc duy nhất để tương thích banner", () => {
    const errors = validateCreateItemFields(
      validCreateValues({ depositPercent: "60" }),
      { todayUtc: TODAY },
    );
    expect(errors).toEqual({
      depositPercent: "Mức cọc phải từ 20% đến 50% giá trị kê khai.",
    });
    expect(summarizeFieldErrors(errors)).toBe(
      "Mức cọc phải từ 20% đến 50% giá trị kê khai.",
    );
  });

  it("phát hiện ngày kết thúc trước ngày bắt đầu, ngày quá khứ và khung ngày chồng lấn", () => {
    const invalidOrder = validateCreateItemFields(
      validCreateValues({
        availabilityRanges: [{ startDate: "2026-12-28", endDate: "2026-12-25" }],
      }),
      { todayUtc: TODAY },
    );
    expect(invalidOrder["availabilityRanges.0.endDate"]).toBe(
      "Ngày kết thúc không được trước ngày bắt đầu.",
    );

    const pastStart = validateCreateItemFields(
      validCreateValues({
        availabilityRanges: [{ startDate: "2026-12-20", endDate: "2026-12-25" }],
      }),
      { todayUtc: TODAY },
    );
    expect(pastStart["availabilityRanges.0.startDate"]).toBe(
      "Ngày bắt đầu phải từ hôm nay trở đi.",
    );

    const overlap = validateCreateItemFields(
      validCreateValues({
        availabilityRanges: [
          { startDate: "2026-12-22", endDate: "2026-12-26" },
          { startDate: "2026-12-26", endDate: "2026-12-29" },
        ],
      }),
      { todayUtc: TODAY },
    );
    expect(overlap["availabilityRanges.1.startDate"]).toBe(
      "Khung ngày này bị chồng lấn với khung ngày khác.",
    );
  });

  it("từ chối URL ảnh không hợp lệ và đường dẫn ảnh biên bản bàn giao theo đúng index", () => {
    const errors = validateCreateItemFields(
      validCreateValues({
        photoUrls: [
          "https://example.com/a.jpg",
          "/api/uploads/evidence.jpg",
          "ftp://bad-protocol.local/a.jpg",
        ],
      }),
      { todayUtc: TODAY },
    );
    expect(errors["photoUrls.0"]).toBeUndefined();
    expect(errors["photoUrls.1"]).toBe(
      "Không dùng đường dẫn ảnh biên bản bàn giao làm ảnh tin đăng.",
    );
    expect(errors["photoUrls.2"]).toContain("URL ảnh không hợp lệ");
  });
});

describe("validateUpdateItemFields (#434)", () => {
  it("trả về {} cho dữ liệu chỉnh sửa hợp lệ", () => {
    const errors = validateUpdateItemFields(
      validUpdateValues({
        availStart: "2026-12-22",
        availEnd: "2026-12-24",
        blockStart: "2026-12-25",
        blockEnd: "2026-12-26",
      }),
      { requirePickupPoint: true, todayUtc: TODAY },
    );
    expect(errors).toEqual({});
  });

  it("gom đồng thời nhiều lỗi và chặn khoảng ngày mở/bảo trì sai hoặc trùng", () => {
    const errors = validateUpdateItemFields(
      validUpdateValues({
        title: "AB",
        condition: "",
        description: "",
        replacementValueVnd: "0",
        depositPercent: "10",
        rateTiers: [
          { minDays: "1", maxDays: "5", pricePerDayVnd: "300000" },
          { minDays: "5", maxDays: "3", pricePerDayVnd: "0" },
        ],
        photosText: "",
        availStart: "2026-12-26",
        availEnd: "2026-12-24",
        blockStart: "2026-12-25",
        blockEnd: "",
        pickupPointIds: [],
      }),
      { requirePickupPoint: true, todayUtc: TODAY },
    );

    expect(errors.title).toBe("Tiêu đề phải có tối thiểu 3 ký tự.");
    expect(errors.condition).toBeTruthy();
    expect(errors.description).toBeTruthy();
    expect(errors.replacementValueVnd).toBeTruthy();
    expect(errors.depositPercent).toBe(
      "Mức cọc phải từ 20% đến 50% giá trị kê khai.",
    );
    expect(errors["rateTiers.1.maxDays"]).toBe(
      "Số ngày tối đa phải lớn hơn hoặc bằng số ngày tối thiểu.",
    );
    expect(errors["rateTiers.1.pricePerDayVnd"]).toBeTruthy();
    expect(errors.photos).toBeTruthy();
    expect(errors.availEnd).toBe("Ngày kết thúc không được trước ngày bắt đầu.");
    expect(errors.blockEnd).toBe("Vui lòng chọn ngày kết thúc.");
    expect(errors.pickupPointIds).toBeTruthy();
  });

  it("báo lỗi chồng lấn bậc giá và trùng ngày mở/bảo trì", () => {
    const errors = validateUpdateItemFields(
      validUpdateValues({
        rateTiers: [
          { minDays: "1", maxDays: "4", pricePerDayVnd: "300000" },
          { minDays: "4", maxDays: "7", pricePerDayVnd: "280000" },
        ],
        availStart: "2026-12-22",
        availEnd: "2026-12-26",
        blockStart: "2026-12-26",
        blockEnd: "2026-12-28",
      }),
      { todayUtc: TODAY },
    );

    expect(errors["rateTiers.1.minDays"]).toBe(
      "Bậc giá này bị chồng lấn với bậc giá khác.",
    );
    expect(errors.blockStart).toBe(
      "Khung ngày bảo trì không được trùng với khung ngày mở cho thuê.",
    );
  });
});
