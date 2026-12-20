import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import {
  expandAvailabilityRanges,
  parseCreateItemInput,
} from "../src/lib/validation/item";
import { AppError } from "../src/server/errors";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  findUserStatusById: vi.fn(),
  findCategoryById: vi.fn(),
  findPolicyValue: vi.fn(),
  createItemWithDetails: vi.fn(),
  listItemsByOwner: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("../src/server/db/client", () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

vi.mock("../src/server/repositories/item.repository", () => ({
  itemRepository: {
    listCategories: vi.fn(),
    listActivePickupPoints: vi.fn().mockResolvedValue([]),
    findActivePickupPointsByIds: vi.fn().mockResolvedValue([]),
    findCategoryById: mocks.findCategoryById,
    findUserStatusById: mocks.findUserStatusById,
    findPolicyValue: mocks.findPolicyValue,
    createItemWithDetails: mocks.createItemWithDetails,
    listItemsByOwner: mocks.listItemsByOwner,
  },
}));

vi.mock("../src/server/services/saved-search-alert.service", () => ({
  matchSavedSearchAlertsForItem: vi.fn().mockResolvedValue({
    matchedAlertCount: 0,
    deliveredCount: 0,
    skippedDuplicateCount: 0,
    notificationIds: [],
  }),
}));

import { GET, POST } from "../src/app/api/items/route";

const TODAY = "2030-05-10";

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: "Sony A7 III + 24-70mm",
    description: "Full-frame kèm 2 pin, sạc và túi chống sốc",
    condition: "Máy đẹp 98%, cảm biến sạch, màn hình không trầy xước",
    categoryId: 1,
    pricePerDayVnd: 450000,
    replacementValueVnd: 32000000,
    depositPercent: 30,
    photoUrls: ["/images/camera.jpg", "https://example.com/a7iii.jpg"],
    availabilityRanges: [
      { startDate: "2030-05-10", endDate: "2030-05-11" },
      { startDate: "2030-05-15", endDate: "2030-05-16" },
    ],
    ...overrides,
  };
}

describe("US-002 validation (parseCreateItemInput)", () => {
  it("chấp nhận dữ liệu hợp lệ và bung đúng ngày UTC không trùng", () => {
    const parsed = parseCreateItemInput(validPayload(), TODAY);
    expect(parsed.title).toBe("Sony A7 III + 24-70mm");
    expect(parsed.description).toBe("Full-frame kèm 2 pin, sạc và túi chống sốc");
    expect(parsed.condition).toBe("Máy đẹp 98%, cảm biến sạch, màn hình không trầy xước");
    expect(parsed.depositPercent).toBe(30);

    const days = expandAvailabilityRanges(parsed.availabilityRanges);
    expect(days.map((d) => d.toISOString().slice(0, 10))).toEqual([
      "2030-05-10",
      "2030-05-11",
      "2030-05-15",
      "2030-05-16",
    ]);
  });

  it("AC-002-02: thiếu trường bắt buộc hoặc < 1 ảnh trả ERR-USR-005", () => {
    expect(() =>
      parseCreateItemInput(validPayload({ title: "  ", photoUrls: [] }), TODAY),
    ).toThrowError(AppError);

    try {
      parseCreateItemInput(validPayload({ title: "", photoUrls: [] }), TODAY);
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it.each([
    { label: "thiếu condition", overrides: { condition: undefined } },
    { label: "condition rỗng", overrides: { condition: "" } },
    { label: "condition chỉ khoảng trắng", overrides: { condition: "   \t\n " } },
    { label: "thiếu description", overrides: { description: undefined } },
    { label: "description rỗng", overrides: { description: "" } },
    { label: "description chỉ khoảng trắng", overrides: { description: "   " } },
  ])("#288: tạo tin $label trả ERR-USR-005", ({ overrides }) => {
    try {
      parseCreateItemInput(validPayload(overrides), TODAY);
      expect.unreachable("Phải ném lỗi ERR-USR-005");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it.each([0, 11, 12])(
    "#288: tạo tin với %i ảnh bị từ chối bằng ERR-USR-005",
    (photoCount) => {
      const photoUrls = Array.from(
        { length: photoCount },
        (_, i) => `https://cdn.example.com/item-${i + 1}.jpg`,
      );
      try {
        parseCreateItemInput(validPayload({ photoUrls }), TODAY);
        expect.unreachable("Phải ném lỗi ERR-USR-005");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-005");
        expect((error as AppError).status).toBe(400);
      }
    },
  );

  it.each([1, 10])(
    "#288: tạo tin với %i ảnh URL hợp lệ (kể cả không có đuôi tệp theo Q7) được chấp nhận",
    (photoCount) => {
      const photoUrls = Array.from({ length: photoCount }, (_, i) =>
        i === 0 ? "/images/camera-main" : `https://cdn.example.com/item/${i + 1}`,
      );
      const parsed = parseCreateItemInput(validPayload({ photoUrls }), TODAY);
      expect(parsed.photoUrls).toHaveLength(photoCount);
      expect(parsed.photoUrls).toEqual(photoUrls);
    },
  );

  it.each([
    "/api/uploads/condition-photos/550e8400-e29b-41d4-a716-446655440000.jpg",
    "/api/uploads/condition-photos/evidence.png?token=1",
    "https://gearloop.vn/api/uploads/condition-photos/evidence.jpg",
    "ftp://example.com/camera.jpg",
    "//evil.example.com/camera.jpg",
    "javascript:alert(1)",
  ])("#288 (Q7): chặn URL ảnh tin đăng không hợp lệ hoặc trỏ vào ảnh bằng chứng bàn giao (%s)", (badUrl) => {
    try {
      parseCreateItemInput(validPayload({ photoUrls: [badUrl] }), TODAY);
      expect.unreachable("Phải ném lỗi ERR-USR-005");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
      expect((error as AppError).status).toBe(400);
    }
  });

  it.each([0, -100000])(
    "AC-002-03: giá thuê %s trả ERR-USR-006",
    (pricePerDayVnd) => {
      try {
        parseCreateItemInput(validPayload({ pricePerDayVnd }), TODAY);
        expect.unreachable("Phải ném lỗi ERR-USR-006");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-006");
        expect((error as AppError).status).toBe(400);
      }
    },
  );

  it.each([19, 51])(
    "AC-002-04: tỷ lệ cọc %s%% ngoài [20, 50] trả ERR-USR-014",
    (depositPercent) => {
      try {
        parseCreateItemInput(validPayload({ depositPercent }), TODAY);
        expect.unreachable("Phải ném lỗi ERR-USR-014");
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).code).toBe("ERR-USR-014");
        expect((error as AppError).status).toBe(400);
      }
    },
  );

  it("AC-002-05: ngày bắt đầu trong quá khứ trả ERR-USR-002", () => {
    try {
      parseCreateItemInput(
        validPayload({
          availabilityRanges: [{ startDate: "2030-05-09", endDate: "2030-05-12" }],
        }),
        TODAY,
      );
      expect.unreachable("Phải ném lỗi ERR-USR-002");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-002");
    }
  });

  it("AC-002-05: ngày kết thúc trước ngày bắt đầu trả ERR-USR-003", () => {
    try {
      parseCreateItemInput(
        validPayload({
          availabilityRanges: [{ startDate: "2030-05-15", endDate: "2030-05-12" }],
        }),
        TODAY,
      );
      expect.unreachable("Phải ném lỗi ERR-USR-003");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-003");
    }
  });

  it("AC-002-07: hai khung ngày rảnh tự chồng lấn bị chặn", () => {
    try {
      parseCreateItemInput(
        validPayload({
          availabilityRanges: [
            { startDate: "2030-05-10", endDate: "2030-05-14" },
            { startDate: "2030-05-14", endDate: "2030-05-16" },
          ],
        }),
        TODAY,
      );
      expect.unreachable("Phải chặn khung ngày chồng lấn");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("ERR-USR-005");
    }
  });
});

describe("/api/items route handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({}),
    );
  });

  it("AC-002-08: chưa đăng nhập gọi POST /api/items trả 401 ERR-SYS-003", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    const req = new Request("http://localhost/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload()),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });
  });

  it("AC-002-08: RENTER gọi POST /api/items trả 403 ERR-USR-008", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 4,
      email: "an@gearloop.local",
      name: "An",
      role: "RENTER",
    });
    const req = new Request("http://localhost/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload()),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
  });

  it("AC-002-01: OWNER tạo tin hợp lệ trả 200 { data } và gọi repository đúng tham số", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      email: "mai@gearloop.local",
      name: "Mai",
      role: "OWNER",
    });
    mocks.findUserStatusById.mockResolvedValue({
      id: 2,
      role: "OWNER",
      isActive: true,
    });
    mocks.findCategoryById.mockResolvedValue({ id: 1, name: "Máy ảnh" });
    mocks.findPolicyValue.mockResolvedValue({ value: "50" });
    mocks.createItemWithDetails.mockResolvedValue({ id: 99, status: "ACTIVE" });

    const req = new Request("http://localhost/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload()),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { id: 99, status: "ACTIVE" },
    });
    expect(mocks.createItemWithDetails).toHaveBeenCalledTimes(1);
    const createdArgs = mocks.createItemWithDetails.mock.calls[0][1];
    expect(createdArgs.ownerId).toBe(2);
    expect(createdArgs.description).toBe("Full-frame kèm 2 pin, sạc và túi chống sốc");
    expect(createdArgs.condition).toBe("Máy đẹp 98%, cảm biến sạch, màn hình không trầy xước");
    expect(createdArgs.photoUrls).toEqual([
      "/images/camera.jpg",
      "https://example.com/a7iii.jpg",
    ]);
    expect(createdArgs.calendarDates).toHaveLength(4);
  });

  it("#288: POST /api/items thiếu condition hoặc 0/11 ảnh trả 400 ERR-USR-005 và không tạo bản ghi", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      email: "mai@gearloop.local",
      name: "Mai",
      role: "OWNER",
    });
    mocks.findUserStatusById.mockResolvedValue({
      id: 2,
      role: "OWNER",
      isActive: true,
    });

    const invalidPayloads = [
      validPayload({ condition: "   " }),
      validPayload({ description: "" }),
      validPayload({ photoUrls: [] }),
      validPayload({
        photoUrls: Array.from({ length: 11 }, (_, i) => `https://cdn.example.com/p-${i + 1}.jpg`),
      }),
      validPayload({
        photoUrls: ["/api/uploads/condition-photos/550e8400-e29b-41d4-a716-446655440000.jpg"],
      }),
    ];

    for (const payload of invalidPayloads) {
      const req = new Request("http://localhost/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const res = await POST(req, { params: Promise.resolve({}) });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code?: string; error?: string };
      expect(body.code).toBe("ERR-USR-005");
    }

    expect(mocks.createItemWithDetails).not.toHaveBeenCalled();
  });

  it("GET /api/items trả danh sách tin của Owner", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      email: "mai@gearloop.local",
      name: "Mai",
      role: "OWNER",
    });
    mocks.listItemsByOwner.mockResolvedValue([{ id: 10, title: "Sony A7 III" }]);

    const req = new Request("http://localhost/api/items");
    const res = await GET(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: [{ id: 10, title: "Sony A7 III" }],
    });
    expect(mocks.listItemsByOwner).toHaveBeenCalledWith(2);
  });
});
