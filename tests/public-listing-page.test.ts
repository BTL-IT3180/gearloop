import { describe, expect, it } from "vitest";
import {
  listingHref,
  normalizeSearchParams,
  resolveListingRequest,
} from "../src/features/items/search-state";
import {
  formatDay,
  formatDayRange,
  formatPercent,
  formatVnd,
} from "../src/features/items/format";
import { errorMessage } from "../src/lib/error-catalog";

// Ngày UTC YYYY-MM-DD: offsetDays âm là quá khứ, dương là tương lai.
const utcDay = (offsetDays: number): string =>
  new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

// Mốc so sánh của schema cũng đo theo UTC, nên hai helper phải dùng cùng quy tắc.
const today = utcDay(0);
const yesterday = utcDay(-1);

describe("normalizeSearchParams", () => {
  it("lấy giá trị đầu tiên khi searchParams lặp lại tên", () => {
    expect(normalizeSearchParams({ q: ["a", "b"] })).toEqual({ q: "a" });
    expect(
      normalizeSearchParams({ categoryId: ["3", "7"], sort: ["price_asc"] }),
    ).toEqual({ categoryId: "3", sort: "price_asc" });
  });

  it("bỏ qua giá trị không phải chuỗi", () => {
    expect(
      normalizeSearchParams({
        q: "máy ảnh",
        page: 2 as unknown as string,
        categoryId: null as unknown as string,
        from: undefined,
      }),
    ).toEqual({ q: "máy ảnh" });
  });

  it("trả object rỗng khi không có params", () => {
    expect(normalizeSearchParams(undefined)).toEqual({});
    expect(normalizeSearchParams({})).toEqual({});
  });
});

describe("AC-004-06: bộ lọc không được làm sập trang", () => {
  it("ngày bắt đầu trong quá khứ giữ nguyên các mặc định và chỉ báo lỗi", () => {
    const { query, error } = resolveListingRequest({ from: yesterday });

    expect(error).toBe(errorMessage("ERR-USR-002"));
    expect(query.from).toBeUndefined();
    expect(query).toMatchObject({
      sort: "newest",
      page: 1,
      pageSize: 12,
    });
  });

  it("ngày kết thúc trước ngày bắt đầu thì bỏ trường gây lỗi và giữ ngày hợp lệ", () => {
    const { query, error } = resolveListingRequest({ from: today, to: yesterday });

    expect(error).toBe(errorMessage("ERR-USR-003"));
    expect(query.to).toBeUndefined();
    expect(query.from).toBe(today);
    expect(query).toMatchObject({
      sort: "newest",
      page: 1,
      pageSize: 12,
    });
  });

  it("từ khóa quá dài báo lỗi tiếng Việt và giữ phần hợp lệ còn lại", () => {
    const { query, error } = resolveListingRequest({
      q: "x".repeat(101),
      page: "2",
    });

    expect(error).not.toBeNull();
    expect(error).toEqual(expect.any(String));
    expect(error?.length ?? 0).toBeGreaterThan(0);
    expect(query.q).toBeUndefined();
    expect(query.page).toBe(2);
  });

  it("trang 0 rơi về mặc định hợp lệ thay vì ném lỗi", () => {
    const { query, error } = resolveListingRequest({ page: "0" });

    expect(error).toBe("Trang phải từ 1 trở lên.");
    expect(query.page).toBe(1);
    expect(query.pageSize).toBe(12);
  });
});

describe("bộ lọc hợp lệ giữ nguyên trạng", () => {
  it("chuẩn hóa từ khóa và giữ đầy đủ lựa chọn hợp lệ", () => {
    const { query, error } = resolveListingRequest({
      q: "  máy ảnh  ",
      categoryId: "3",
      from: today,
      to: today,
      sort: "price_asc",
      page: "2",
      pageSize: "24",
    });

    expect(error).toBeNull();
    expect(query).toEqual({
      q: "máy ảnh",
      categoryId: 3,
      from: today,
      to: today,
      sort: "price_asc",
      page: 2,
      pageSize: 24,
    });
  });

  it("không có tham số nào thì dùng mặc định của schema", () => {
    expect(resolveListingRequest({})).toEqual({
      query: { sort: "newest", page: 1, pageSize: 12 },
      error: null,
    });
  });
});

describe("listingHref", () => {
  const base = resolveListingRequest({}).query;

  it("không sinh dấu hỏi khi không có lọc nào", () => {
    expect(listingHref(base, {})).toBe("/items");
  });

  it("ghi nhận trang trong tham số truy vấn", () => {
    expect(listingHref(base, { page: 2 })).toContain("page=2");
  });

  it("giữ nguyên bộ lọc đang dùng khi sang trang khác", () => {
    const filtered = resolveListingRequest({
      q: "máy ảnh",
      categoryId: "3",
      from: today,
      to: today,
      sort: "price_asc",
      page: "2",
      pageSize: "24",
    }).query;

    expect(listingHref(filtered, { page: 2 })).toBe(
      `/items?q=m%C3%A1y+%E1%BA%A3nh&categoryId=3&from=${today}&to=${today}&sort=price_asc&page=2&pageSize=24`,
    );
  });

  it("không lặp lại các giá trị mặc định trong href", () => {
    const href = listingHref(base, {});
    expect(href).not.toContain("page=1");
    expect(href).not.toContain("pageSize=12");
    expect(href).not.toContain("sort=newest");
  });
});

describe("định dạng tiếng Việt", () => {
  it("giá tiền theo dạng có dấu chấm phân cách nghìn và kèm đồng", () => {
    const rendered = formatVnd(150000);
    expect(rendered).toContain("150.000");
    expect(rendered).toContain("₫");
  });

  it("báo rõ khi chưa niêm yết giá", () => {
    expect(formatVnd(null)).toBe("Đang cập nhật");
  });

  it("phần trăm không lấy phần thập phân", () => {
    expect(formatPercent(35)).toBe("35%");
  });

  it("ngày ISO chuyển thành ngày/tháng/năm", () => {
    expect(formatDay("2026-11-30")).toBe("30/11/2026");
  });

  it("khung ngày nối hai mốc bằng gạch nối en-dash có khoảng trắng hai bên", () => {
    expect(formatDayRange("2026-11-30", "2026-12-02")).toBe(
      "30/11/2026 – 02/12/2026",
    );
  });

  it("khung ngày trong cùng một ngày chỉ hiện một mốc", () => {
    expect(formatDayRange("2026-11-30", "2026-11-30")).toBe("30/11/2026");
  });
});