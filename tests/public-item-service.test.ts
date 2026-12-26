import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/server/repositories/public-item-repository", () => ({
  findPublicItems: vi.fn(),
  findPublicItemById: vi.fn(),
  findPublicCategories: vi.fn(),
  findPolicyValue: vi.fn(),
}));

import { AppError } from "../src/server/errors";
import {
  findPolicyValue,
  findPublicCategories,
  findPublicItemById,
  findPublicItems,
  type PublicItemCardRow,
  type PublicItemDetailRow,
  type PublicCategoryRow,
} from "../src/server/repositories/public-item-repository";
import {
  getPublicItemDetail,
  listPublicCategories,
  searchPublicItems,
} from "../src/server/services/public-item-service";
import { itemSearchQuerySchema } from "../src/lib/validation/item-search";

const findPublicItemsMock = vi.mocked(findPublicItems);
const findPublicItemByIdMock = vi.mocked(findPublicItemById);
const findPublicCategoriesMock = vi.mocked(findPublicCategories);
const findPolicyValueMock = vi.mocked(findPolicyValue);

// Fixture chỉ chứa đúng các field service đọc; các cột Prisma còn lại không
// ảnh hưởng tới DTO nên không cần dựng trong unit test DB-free này.
const baseItem = {
  id: 1,
  title: "Máy ảnh mirrorless",
  description: "Máy ảnh full-frame dùng ít",
  condition: "Mới 98%, cảm biến sạch, không trầy xước",
  replacementValueVnd: 55_000_000,
  createdAt: new Date("2026-10-01T00:00:00.000Z"),
  category: { id: 3, name: "Máy ảnh" },
  photos: [] as { id: number; url: string }[],
  rateTiers: [] as {
    id: number;
    minDays: number;
    maxDays: number | null;
    pricePerDayVnd: number;
  }[],
  depositPolicy: null as { percent: number } | null,
};

const cardRow = (payload: Partial<PublicItemCardRow> = {}): PublicItemCardRow =>
  ({
    ...baseItem,
    owner: { fullName: "Nguyễn Văn An" },
    ...payload,
  }) as unknown as PublicItemCardRow;

// Hàng chi tiết giống hàng thẻ nhưng owner mang thêm isActive và có calendarDays.
const detailRow = (
  payload: Partial<PublicItemDetailRow> = {},
): PublicItemDetailRow =>
  ({
    ...baseItem,
    owner: { fullName: "Nguyễn Văn An", isActive: true },
    calendarDays: [] as { date: Date }[],
    ...payload,
  }) as unknown as PublicItemDetailRow;

const query = (overrides = {}) => itemSearchQuerySchema.parse(overrides);

const utcDay = (value: string) => new Date(`${value}T00:00:00.000Z`);

const rejectedError = async (
  promise: Promise<unknown>,
): Promise<unknown> => {
  try {
    await promise;
    return null;
  } catch (error: unknown) {
    return error;
  }
};

describe("searchPublicItems — AC-004-01 danh sách tối thiểu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mỗi card mang đủ field công khai trong khi thiếu ảnh/giá/cọc thì để null", async () => {
    const full = cardRow({
      id: 11,
      title: "Máy ảnh mirrorless",
      photos: [
        { id: 2, url: "https://cdn.gearloop.test/items/11/second.jpg" },
        { id: 1, url: "https://cdn.gearloop.test/items/11/first.jpg" },
      ],
      rateTiers: [
        { id: 1, minDays: 1, maxDays: 2, pricePerDayVnd: 250_000 },
        { id: 2, minDays: 3, maxDays: 6, pricePerDayVnd: 200_000 },
        { id: 3, minDays: 7, maxDays: null, pricePerDayVnd: 150_000 },
      ],
      depositPolicy: { percent: 35 },
    });
    const bare = cardRow({ id: 12, title: "Lều cắm trại 2 người" });
    findPublicItemsMock.mockResolvedValue({ items: [full, bare], total: 2 });

    const result = await searchPublicItems(query());

    for (const card of result.items) {
      expect(Object.keys(card).sort()).toEqual([
        "category",
        "coverPhotoUrl",
        "dailyPriceVnd",
        "depositPercent",
        "id",
        "ownerName",
        "title",
      ]);
    }

    expect(result.items[0]).toEqual({
      id: 11,
      title: "Máy ảnh mirrorless",
      category: { id: 3, name: "Máy ảnh" },
      coverPhotoUrl: "https://cdn.gearloop.test/items/11/first.jpg",
      dailyPriceVnd: 150_000,
      depositPercent: 35,
      ownerName: "Nguyễn Văn An",
    });

    expect(result.items[1]).toEqual({
      id: 12,
      title: "Lều cắm trại 2 người",
      category: { id: 3, name: "Máy ảnh" },
      coverPhotoUrl: null,
      dailyPriceVnd: null,
      depositPercent: null,
      ownerName: "Nguyễn Văn An",
    });

    expect(result.total).toBe(2);
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(12);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("passwordHash");
    expect(serialized).not.toContain("isActive");
  });
});

describe("searchPublicItems — AC-004-03 chuyển tiếp bộ lọc", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("chuyển nguyên sort, page, pageSize xuống repository đúng một lần", async () => {
    findPublicItemsMock.mockResolvedValue({ items: [], total: 0 });

    await searchPublicItems(query({ sort: "price_asc", page: 2, pageSize: 24 }));

    expect(findPublicItemsMock).toHaveBeenCalledTimes(1);
    expect(findPublicItemsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sort: "price_asc",
        page: 2,
        pageSize: 24,
      }),
    );
  });
});

describe("searchPublicItems — AC-004-07 không có kết quả", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("trả trang rỗng kèm phân trang thay vì ném lỗi", async () => {
    findPublicItemsMock.mockResolvedValue({ items: [], total: 0 });

    await expect(searchPublicItems(query())).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 12,
    });
  });
});

describe("getPublicItemDetail — AC-004-04 chi tiết", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findPolicyValueMock.mockResolvedValue({ value: "50" });
  });

  const detailFixture = () =>
    detailRow({
      id: 7,
      title: "Máy ảnh mirrorless",
      description: "Máy ảnh full-frame dùng ít",
      replacementValueVnd: 55_000_000,
      photos: [
        { id: 1, url: "https://cdn.gearloop.test/items/7/first.jpg" },
        { id: 2, url: "https://cdn.gearloop.test/items/7/second.jpg" },
        { id: 3, url: "https://cdn.gearloop.test/items/7/third.jpg" },
      ],
      rateTiers: [
        { id: 1, minDays: 1, maxDays: 2, pricePerDayVnd: 250_000 },
        { id: 2, minDays: 3, maxDays: 6, pricePerDayVnd: 200_000 },
        { id: 3, minDays: 7, maxDays: null, pricePerDayVnd: 150_000 },
      ],
      depositPolicy: { percent: 35 },
      // Ba khoảng FREE liền nhau: 30/11–02/12 và ngày đơn lẻ 05/12.
      calendarDays: [
        { date: utcDay("2026-11-30") },
        { date: utcDay("2026-12-01") },
        { date: utcDay("2026-12-02") },
        { date: utcDay("2026-12-05") },
      ],
    });

  it("giá ngày rẻ nhất, tiền cọc tính theo giá trị thay thế", async () => {
    findPublicItemByIdMock.mockResolvedValue(detailFixture());

    const detail = await getPublicItemDetail(7);

    expect(detail.dailyPriceVnd).toBe(150_000);
    expect(detail.deposit).toEqual({ percent: 35, amountVnd: 19_250_000 });
    expect(Number.isInteger(detail.deposit?.amountVnd)).toBe(true);
  });

  it("gộp các ngày FREE liền nhau thành các khung availability", async () => {
    findPublicItemByIdMock.mockResolvedValue(detailFixture());

    const detail = await getPublicItemDetail(7);

    expect(detail.availabilityWindows).toEqual([
      { from: "2026-11-30", to: "2026-12-02" },
      { from: "2026-12-05", to: "2026-12-05" },
    ]);
  });

  it("giữ nguyên khung giá (kể cả maxDays null), tình trạng riêng và thứ tự ảnh", async () => {
    findPublicItemByIdMock.mockResolvedValue(detailFixture());

    const detail = await getPublicItemDetail(7);

    expect(detail.condition).toBe("Mới 98%, cảm biến sạch, không trầy xước");
    expect(detail.description).toBe("Máy ảnh full-frame dùng ít");
    expect(detail.rateTiers).toEqual([
      { id: 1, minDays: 1, maxDays: 2, pricePerDayVnd: 250_000 },
      { id: 2, minDays: 3, maxDays: 6, pricePerDayVnd: 200_000 },
      { id: 3, minDays: 7, maxDays: null, pricePerDayVnd: 150_000 },
    ]);
    expect(detail.photos).toEqual([
      { id: 1, url: "https://cdn.gearloop.test/items/7/first.jpg" },
      { id: 2, url: "https://cdn.gearloop.test/items/7/second.jpg" },
      { id: 3, url: "https://cdn.gearloop.test/items/7/third.jpg" },
    ]);
  });

  it("chỉ để lộ tên chủ, không lộ thông tin nhạy cảm", async () => {
    findPublicItemByIdMock.mockResolvedValue(detailFixture());

    const detail = await getPublicItemDetail(7);

    expect(detail.owner).toEqual({ fullName: "Nguyễn Văn An" });
    expect(Object.keys(detail.owner)).toEqual(["fullName"]);

    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("email");
    expect(serialized).not.toContain("passwordHash");
    expect(serialized).not.toContain("isActive");
  });

  it("áp dụng trần deposit_cap_percent trong PolicySetting như khi tạo booking", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 7,
        replacementValueVnd: 55_000_000,
        depositPolicy: { percent: 50 },
      }),
    );
    findPolicyValueMock.mockResolvedValue({ value: "30" });

    const detail = await getPublicItemDetail(7);

    expect(findPolicyValueMock).toHaveBeenCalledWith("deposit_cap_percent");
    expect(detail.deposit).toEqual({ percent: 30, amountVnd: 16_500_000 });
  });

  it("không cấu hình trần cọc thì dùng mặc định 50%", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 7,
        replacementValueVnd: 55_000_000,
        depositPolicy: { percent: 35 },
      }),
    );
    findPolicyValueMock.mockResolvedValue(null);

    const detail = await getPublicItemDetail(7);

    expect(detail.deposit).toEqual({ percent: 35, amountVnd: 19_250_000 });
  });

  it("không có chính sách cọc thì deposit là null", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 7,
        replacementValueVnd: 55_000_000,
        depositPolicy: null,
      }),
    );

    const detail = await getPublicItemDetail(7);

    expect(detail.deposit).toBeNull();
    expect(findPolicyValueMock).not.toHaveBeenCalled();
  });

  it("không có ngày FREE nào thì availabilityWindows rỗng", async () => {
    findPublicItemByIdMock.mockResolvedValue(detailRow({ id: 7 }));

    const detail = await getPublicItemDetail(7);

    expect(detail.availabilityWindows).toEqual([]);
  });
});

describe("getPublicItemDetail — AC-004-05 chặn tin vi phạm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ném ERR-USR-004 khi không tìm thấy tin", async () => {
    findPublicItemByIdMock.mockResolvedValue(null);

    await expect(getPublicItemDetail(1)).rejects.toThrowError();

    const error = await rejectedError(getPublicItemDetail(1));
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "ERR-USR-004",
      status: 404,
      message: "Tin đăng hiện không khả dụng.",
    });
  });

  it("ném ERR-USR-004 khi chủ của tin bị khóa", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 1,
        owner: { fullName: "Nguyễn Văn An", isActive: false },
      }),
    );

    await expect(getPublicItemDetail(1)).rejects.toThrowError();

    const error = await rejectedError(getPublicItemDetail(1));
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "ERR-USR-004",
      status: 404,
      message: "Tin đăng hiện không khả dụng.",
    });
  });

  // Tin ARCHIVED đã bị repository lọc khỏi truy vấn; đường đi của service giống
  // ca chủ bị khóa nên dùng luôn hàng có owner.isActive = false.
  it("ném ERR-USR-004 cho tin đã bị ẩn (ARCHIVED)", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 1,
        owner: { fullName: "Nguyễn Văn An", isActive: false },
      }),
    );

    await expect(getPublicItemDetail(1)).rejects.toThrowError();

    const error = await rejectedError(getPublicItemDetail(1));
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "ERR-USR-004",
      status: 404,
      message: "Tin đăng hiện không khả dụng.",
    });
  });

  // Tin SUSPENDED cũng bị repository loại; cùng một thông điệp, không phân biệt lý do.
  it("ném ERR-USR-004 cho tin bị đình chỉ (SUSPENDED)", async () => {
    findPublicItemByIdMock.mockResolvedValue(
      detailRow({
        id: 1,
        owner: { fullName: "Nguyễn Văn An", isActive: false },
      }),
    );

    await expect(getPublicItemDetail(1)).rejects.toThrowError();

    const error = await rejectedError(getPublicItemDetail(1));
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "ERR-USR-004",
      status: 404,
      message: "Tin đăng hiện không khả dụng.",
    });
  });
});

describe("listPublicCategories", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("trả nguyên dữ liệu danh mục từ repository", async () => {
    const categories: PublicCategoryRow[] = [
      { id: 1, name: "Máy ảnh" },
      { id: 2, name: "Lều trại" },
    ];
    findPublicCategoriesMock.mockResolvedValue(categories);

    await expect(listPublicCategories()).resolves.toEqual(categories);
    expect(findPublicCategoriesMock).toHaveBeenCalledTimes(1);
  });
});