import { describe, expect, it } from "vitest";
import { itemSearchQuerySchema, itemIdSchema } from "../src/lib/validation/item-search";
import { z } from "zod";
import { errorMessage } from "../src/lib/error-catalog";

// Mốc "hôm nay" theo UTC, cùng quy tắc với schema (toISOString().slice(0, 10)).
const todayUtc = () => new Date().toISOString().slice(0, 10);
const shiftUtc = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

// Kiểu chung cho kết quả safeParse của Zod v3, không phụ thuộc vào tên hàm schema.
type SafeParseResult = z.SafeParseReturnType<unknown, unknown>;

const firstIssue = (result: SafeParseResult) => {
  if (result.success) throw new Error("Kỳ vọng parse thất bại nhưng schema đã chấp nhận");
  return result.error.issues[0];
};

const expectFieldIssue = (result: SafeParseResult, path: string, message?: string) => {
  expect(result.success).toBe(false);
  const issue = firstIssue(result);
  expect(issue.path[0]).toBe(path);
  if (message !== undefined) expect(issue.message).toBe(message);
};

describe("từ khóa tìm kiếm", () => {
  it("cắt khoảng trắng hai đầu của từ khóa", () => {
    const result = itemSearchQuerySchema.safeParse({ q: "  máy ảnh  " });
    expect(result.success).toBe(true);
    expect(result.data?.q).toBe("máy ảnh");
  });

  it.each(["", "   "])("bỏ qua từ khóa rỗng hoặc chỉ khoảng trắng (%j)", (q) => {
    const result = itemSearchQuerySchema.safeParse({ q });
    expect(result.success).toBe(true);
    expect(result.data?.q).toBeUndefined();
  });

  it("chấp nhận từ khóa đúng 100 ký tự", () => {
    const keyword = "a".repeat(100);
    const result = itemSearchQuerySchema.safeParse({ q: keyword });
    expect(result.success).toBe(true);
    expect(result.data?.q).toBe(keyword);
  });

  it("từ chối từ khóa 101 ký tự và trả lỗi ở trường q", () => {
    const result = itemSearchQuerySchema.safeParse({ q: "a".repeat(101) });
    expectFieldIssue(result, "q");
  });

  it("hợp lệ khi không truyền từ khóa", () => {
    const result = itemSearchQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    expect(result.data?.q).toBeUndefined();
  });
});

describe("danh mục lọc", () => {
  it("ép chuỗi số thành categoryId", () => {
    const result = itemSearchQuerySchema.safeParse({ categoryId: "3" });
    expect(result.success).toBe(true);
    expect(result.data?.categoryId).toBe(3);
  });

  it.each(["0", "-2", "abc", "1.5"])("từ chối categoryId không hợp lệ (%j)", (categoryId) => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ categoryId }), "categoryId");
  });

  it("bỏ qua categoryId là chuỗi rỗng khi người dùng bỏ chọn lọc", () => {
    const result = itemSearchQuerySchema.safeParse({ categoryId: "" });
    expect(result.success).toBe(true);
    expect(result.data?.categoryId).toBeUndefined();
  });
});

describe("ngày lọc", () => {
  it("chấp nhận ngày bắt đầu là hôm nay theo UTC", () => {
    const result = itemSearchQuerySchema.safeParse({ from: todayUtc() });
    expect(result.success).toBe(true);
    expect(result.data?.from).toBe(todayUtc());
  });

  it("từ chối ngày bắt đầu trong quá khứ bằng thông điệp ERR-USR-002", () => {
    const result = itemSearchQuerySchema.safeParse({ from: shiftUtc(-1) });
    expectFieldIssue(result, "from", errorMessage("ERR-USR-002"));
  });

  it("từ chối ngày kết thúc trước ngày bắt đầu bằng thông điệp ERR-USR-003", () => {
    const result = itemSearchQuerySchema.safeParse({ from: shiftUtc(7), to: todayUtc() });
    expectFieldIssue(result, "to", errorMessage("ERR-USR-003"));
  });

  it("chấp nhận thuê trong cùng một ngày", () => {
    const day = todayUtc();
    const result = itemSearchQuerySchema.safeParse({ from: day, to: day });
    expect(result.success).toBe(true);
    expect(result.data?.to).toBe(day);
  });

  it("không ràng buộc ngày bắt đầu khi chỉ truyền ngày kết thúc", () => {
    const result = itemSearchQuerySchema.safeParse({ to: shiftUtc(-5) });
    expect(result.success).toBe(true);
    expect(result.data?.to).toBe(shiftUtc(-5));
  });

  it.each(["15/11/2026", "2026-02-30", "2026-13-01"])(
    "từ chối ngày sai định dạng ở trường from (%s)",
    (from) => {
      expectFieldIssue(itemSearchQuerySchema.safeParse({ from }), "from");
    },
  );

  it.each(["15/11/2026", "2026-02-30", "2026-13-01"])(
    "từ chối ngày sai định dạng ở trường to (%s)",
    (to) => {
      expectFieldIssue(itemSearchQuerySchema.safeParse({ to }), "to");
    },
  );

  it("từ chối ngày thiếu số 0 ở đầu tháng", () => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ from: "2026-1-5" }), "from");
  });
});

describe("sắp xếp và phân trang", () => {
  it("dùng mặc định newest, trang 1 và 12 tin mỗi trang", () => {
    const result = itemSearchQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    expect(result.data?.sort).toBe("newest");
    expect(result.data?.page).toBe(1);
    expect(result.data?.pageSize).toBe(12);
  });

  it.each(["newest", "price_asc", "price_desc"] as const)("giữ nguyên kiểu sắp xếp %s", (sort) => {
    const result = itemSearchQuerySchema.safeParse({ sort });
    expect(result.success).toBe(true);
    expect(result.data?.sort).toBe(sort);
  });

  it("từ chối kiểu sắp xếp không hợp lệ", () => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ sort: "cheap" }), "sort");
  });

  it.each(["0", "-1", "abc"])("từ chối số trang không hợp lệ (%j)", (page) => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ page }), "page");
  });

  it("ép chuỗi số trang thành số", () => {
    const result = itemSearchQuerySchema.safeParse({ page: "2" });
    expect(result.success).toBe(true);
    expect(result.data?.page).toBe(2);
  });

  it("chấp nhận cỡ trang tối đa 48 tin", () => {
    const result = itemSearchQuerySchema.safeParse({ pageSize: "48" });
    expect(result.success).toBe(true);
    expect(result.data?.pageSize).toBe(48);
  });

  it("từ chối cỡ trang vượt quá 48 tin", () => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ pageSize: "49" }), "pageSize");
  });

  it("từ chối cỡ trang bằng 0", () => {
    expectFieldIssue(itemSearchQuerySchema.safeParse({ pageSize: "0" }), "pageSize");
  });
});

describe("tham số id tin đăng", () => {
  it("ép chuỗi id thành số", () => {
    expect(itemIdSchema.safeParse("12").data).toBe(12);
  });

  it.each(["abc", "0", "-3", "", "1.5"])("từ chối id không hợp lệ (%j)", (id) => {
    expect(firstIssue(itemIdSchema.safeParse(id)).message).toBe(errorMessage("ERR-USR-004"));
  });
});

describe("tổ hợp bộ lọc thực tế", () => {
  it("chuẩn hóa từ khóa rỗng, giữ ngày thuê và ép kiểu phân trang", () => {
    const result = itemSearchQuerySchema.safeParse({
      q: "  ",
      from: todayUtc(),
      to: shiftUtc(3),
      sort: "price_asc",
      page: "2",
      pageSize: "24",
    });
    expect(result.success).toBe(true);
    expect(result.data?.q).toBeUndefined();
    expect(result.data?.from).toBe(todayUtc());
    expect(result.data?.to).toBe(shiftUtc(3));
    expect(result.data?.sort).toBe("price_asc");
    expect(result.data?.page).toBe(2);
    expect(result.data?.pageSize).toBe(24);
  });
});