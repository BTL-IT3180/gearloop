import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/server/services/public-item-service", () => ({
  searchPublicItems: vi.fn(),
  getPublicItemDetail: vi.fn(),
}));

import { getPublicItemDetail, searchPublicItems } from "../src/server/services/public-item-service";
import { GET as GET_ITEMS } from "../src/app/api/items/search/route";
import { GET as GET_ITEM, PATCH as PATCH_ITEM } from "../src/app/api/items/[id]/route";
import { AppError } from "../src/server/errors";
import { errorMessage } from "../src/lib/error-catalog";
import type { PublicItemDetail, PublicItemListResult } from "../src/server/services/public-item-service";

const searchPublicItemsMock = vi.mocked(searchPublicItems);
const getPublicItemDetailMock = vi.mocked(getPublicItemDetail);

const listResult: PublicItemListResult = {
  items: [
    {
      id: 11,
      title: "Máy ảnh Canon R50 kit 18-45mm",
      category: { id: 3, name: "Máy ảnh" },
      coverPhotoUrl: "https://cdn.test/canon-r50.jpg",
      dailyPriceVnd: 320000,
      depositPercent: 30,
      ownerName: "Trần Thị B",
    },
    {
      id: 12,
      title: "Máy quay Sony ZV-E10",
      category: { id: 3, name: "Máy ảnh" },
      coverPhotoUrl: null,
      dailyPriceVnd: 450000,
      depositPercent: null,
      ownerName: "Lê Văn C",
    },
  ],
  total: 57,
  page: 2,
  pageSize: 24,
};

const detailResult: PublicItemDetail = {
  id: 7,
  title: "Máy ảnh Fujifilm X-T30 II",
  description: "Máy kèm ống kính 18-55mm, sạc và túi đựng.",
  condition: "Máy mới 99%, dùng chưa quá 10 lần chụp.",
  category: { id: 3, name: "Máy ảnh" },
  replacementValueVnd: 28000000,
  owner: { fullName: "Trần Thị B" },
  photos: [
    { id: 101, url: "https://cdn.test/fuji-1.jpg" },
    { id: 102, url: "https://cdn.test/fuji-2.jpg" },
  ],
  rateTiers: [
    { id: 201, minDays: 1, maxDays: 3, pricePerDayVnd: 350000 },
    { id: 202, minDays: 4, maxDays: null, pricePerDayVnd: 300000 },
  ],
  dailyPriceVnd: 350000,
  deposit: { percent: 30, amountVnd: 8400000 },
  availabilityWindows: [
    { from: "2026-12-01", to: "2026-12-05" },
    { from: "2026-12-10", to: "2026-12-12" },
  ],
  pickupPoints: [],
};

// Mốc ngày theo UTC, cùng quy tắc toISOString().slice(0,10) mà schema dùng để so "hôm nay".
const todayUtc = new Date().toISOString().slice(0, 10);
const yesterdayUtc = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const itemsUrl = (query = "") => `http://localhost/api/items${query === "" ? "" : `?${query}`}`;
const itemUrl = (id: string) => `http://localhost/api/items/${id}`;
const itemContext = (id: string) => ({ params: Promise.resolve({ id }) });

const readBody = async (response: Response) => {
  const body: unknown = await response.json();
  return body as Record<string, unknown>;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("route danh sách tin công khai", () => {
  it("trả envelope { data } khi bộ lọc hợp lệ và ép kiểu số cho phân trang", async () => {
    searchPublicItemsMock.mockResolvedValue(listResult);

    const response = await GET_ITEMS(
      new Request(itemsUrl("q=camera&sort=price_asc&page=2&pageSize=24")),
    );

    expect(response.status).toBe(200);
    expect(await readBody(response)).toEqual({ data: listResult });
    expect(searchPublicItemsMock).toHaveBeenCalledTimes(1);
    expect(searchPublicItemsMock).toHaveBeenCalledWith({
      q: "camera",
      sort: "price_asc",
      page: 2,
      pageSize: 24,
    });
  });

  it("không có tham số truy vấn thì dùng mặc định trang 1, 12 tin mỗi trang, sort newest", async () => {
    searchPublicItemsMock.mockResolvedValue(listResult);

    const response = await GET_ITEMS(new Request(itemsUrl()));

    expect(response.status).toBe(200);
    expect(searchPublicItemsMock).toHaveBeenCalledTimes(1);
    const query = searchPublicItemsMock.mock.calls[0][0];
    expect(query).toEqual({
      q: undefined,
      categoryId: undefined,
      from: undefined,
      to: undefined,
      sort: "newest",
      page: 1,
      pageSize: 12,
    });
  });

  it("AC-004-06: 'from' trước hôm nay trả 400 ERR-USR-002 và không gọi service", async () => {
    const response = await GET_ITEMS(new Request(itemsUrl(`from=${yesterdayUtc}`)));

    expect(response.status).toBe(400);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-USR-002");
    expect(body.error).toBe(errorMessage("ERR-USR-002"));
    expect(body.data).toBeUndefined();
    expect(searchPublicItemsMock).not.toHaveBeenCalled();
  });

  it("AC-004-06: 'to' nhỏ hơn 'from' trả 400 ERR-USR-003 và không gọi service", async () => {
    const response = await GET_ITEMS(
      new Request(itemsUrl(`from=${todayUtc}&to=${yesterdayUtc}`)),
    );

    expect(response.status).toBe(400);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-USR-003");
    expect(body.error).toBe(errorMessage("ERR-USR-003"));
    expect(body.data).toBeUndefined();
    expect(searchPublicItemsMock).not.toHaveBeenCalled();
  });

  it.each([
    { moTa: "từ khóa 101 ký tự", query: `q=${"a".repeat(101)}` },
    { moTa: "danh mục không phải số", query: "categoryId=abc" },
    { moTa: "trang 0", query: "page=0" },
    { moTa: "49 tin mỗi trang", query: "pageSize=49" },
    { moTa: "kiểu sắp xếp không hợp lệ", query: "sort=cheap" },
  ])("$moTa trả 400 ERR-USR-005 với thông điệp tiếng Việt, không rơi vào 500", async ({ query }) => {
    const response = await GET_ITEMS(new Request(itemsUrl(query)));

    expect(response.status).toBe(400);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-USR-005");
    expect(body.error).not.toBe("");
    expect(body.error).toMatch(/[\u00C0-\u024F\u1EA0-\u1FFF]/);
    expect(body.error).not.toContain("{danh sách trường}");
    expect(body.data).toBeUndefined();
    expect(searchPublicItemsMock).not.toHaveBeenCalled();
  });
});

describe("route chi tiết một tin công khai", () => {
  it("trả envelope { data } và chuyển id đã ép kiểu số cho service", async () => {
    getPublicItemDetailMock.mockResolvedValue(detailResult);

    const response = await GET_ITEM(new Request(itemUrl("7")), itemContext("7"));

    expect(response.status).toBe(200);
    expect(await readBody(response)).toEqual({ data: detailResult });
    expect(getPublicItemDetailMock).toHaveBeenCalledTimes(1);
    expect(getPublicItemDetailMock).toHaveBeenCalledWith(7);
  });

  it.each([
    { moTa: "id không phải số", id: "abc" },
    { moTa: "id bằng 0", id: "0" },
    { moTa: "id âm", id: "-1" },
    { moTa: "id rỗng", id: "" },
  ])(
    "AC-004-05: $moTa trả 404 ERR-USR-004 thay vì 500 và không hỏi service",
    async ({ id }) => {
      const response = await GET_ITEM(new Request(itemUrl(id)), itemContext(id));

      expect(response.status).toBe(404);
      const body = await readBody(response);
      expect(body.code).toBe("ERR-USR-004");
      expect(body.error).toBe(errorMessage("ERR-USR-004"));
      expect(body.data).toBeUndefined();
      expect(getPublicItemDetailMock).not.toHaveBeenCalled();
    },
  );

  it("AC-004-05: tin không khả dụng (SUSPENDED/ARCHIVED/chủ bị khóa/không tồn tại) trả cùng một phản hồi 404", async () => {
    getPublicItemDetailMock.mockRejectedValueOnce(new AppError("ERR-USR-004"));

    const response = await GET_ITEM(new Request(itemUrl("9")), itemContext("9"));

    expect(response.status).toBe(404);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-USR-004");
    expect(body.error).toBe(errorMessage("ERR-USR-004"));
    expect(body.data).toBeUndefined();
    expect(getPublicItemDetailMock).toHaveBeenCalledWith(9);
  });
});

describe("lỗi hệ thống của service", () => {
  it("lỗi chưa phân loại khi lọc tin trả 500 ERR-SYS-001, không lộ thông tin nội bộ", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    searchPublicItemsMock.mockRejectedValue(new Error("secret internal detail"));

    const response = await GET_ITEMS(new Request(itemsUrl("q=camera")));
    consoleError.mockRestore();

    expect(response.status).toBe(500);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-SYS-001");
    expect(body.error).toBe(errorMessage("ERR-SYS-001"));
    expect(body.data).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("secret internal detail");
  });

  it("lỗi chưa phân loại khi xem chi tiết trả 500 ERR-SYS-001, không lộ thông tin nội bộ", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    getPublicItemDetailMock.mockRejectedValue(new Error("secret internal detail"));

    const response = await GET_ITEM(new Request(itemUrl("7")), itemContext("7"));
    consoleError.mockRestore();

    expect(response.status).toBe(500);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-SYS-001");
    expect(body.error).toBe(errorMessage("ERR-SYS-001"));
    expect(body.data).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("secret internal detail");
  });
});

describe("PATCH /api/items/[id] — kiểm tra tình trạng và ảnh theo #288 & Q7", () => {
  it.each([
    { moTa: "condition rỗng", payload: { condition: "   " } },
    { moTa: "description rỗng", payload: { description: "" } },
    { moTa: "0 ảnh", payload: { photos: [] } },
    {
      moTa: "11 ảnh",
      payload: {
        photos: Array.from({ length: 11 }, (_, i) => ({
          url: `https://cdn.test/photo-${i + 1}.jpg`,
        })),
      },
    },
    {
      moTa: "URL ảnh trỏ vào kho bằng chứng bàn giao (/api/uploads/)",
      payload: {
        photos: [{ url: "/api/uploads/condition-photos/550e8400-e29b-41d4-a716-446655440000.jpg" }],
      },
    },
  ])("từ chối $moTa với 400 ERR-USR-005", async ({ payload }) => {
    const response = await PATCH_ITEM(
      new Request(itemUrl("7"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
      itemContext("7"),
    );

    expect(response.status).toBe(400);
    const body = await readBody(response);
    expect(body.code).toBe("ERR-USR-005");
    expect(body.data).toBeUndefined();
  });
});
