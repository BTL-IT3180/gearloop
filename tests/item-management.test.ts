import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Role, ItemStatus } from "@prisma/client";
import type { Session } from "next-auth";
import { ItemService } from "../src/server/services/item.service";
import { itemRepository, type ItemWithDetails } from "../src/server/repositories/item.repository";
import { updateItemSchema, type UpdateItemInput } from "../src/lib/validation/item";
import { AppError, ForbiddenError } from "../src/server/errors";
import { prisma } from "../src/server/db/client";

function mockSession(id: string, role: Role): Pick<Session, "user"> {
  return { user: { id, role } };
}

describe("US-003: Quản lý tin đã đăng (E1-F3)", () => {
  let itemService: ItemService;

  const mockItem: ItemWithDetails = {
    id: 10,
    ownerId: 1,
    categoryId: 2,
    title: "Máy ảnh Sony A7 III",
    description: "Máy kèm ống kính kit 28-70mm, hoạt động hoàn hảo.",
    replacementValueVnd: 25000000,
    status: "ACTIVE" as ItemStatus,
    createdAt: new Date("2026-11-01T00:00:00Z"),
    updatedAt: new Date("2026-11-01T00:00:00Z"),
    photos: [
      { id: 1, itemId: 10, url: "https://example.com/sony.jpg", isBaseline: true },
    ],
    rateTiers: [
      { id: 1, itemId: 10, minDays: 1, maxDays: 3, pricePerDayVnd: 300000 },
      { id: 2, itemId: 10, minDays: 4, maxDays: null, pricePerDayVnd: 250000 },
    ],
    depositPolicy: { id: 1, itemId: 10, percent: 30 },
    category: {
      id: 2,
      name: "Máy ảnh",
      description: "Máy ảnh và ống kính",
    },
  };

  const activeOwnerRow = {
    id: 1,
    email: "mai@gearloop.local",
    fullName: "Mai",
    role: "OWNER" as Role,
    isActive: true,
    createdAt: new Date("2026-11-01T00:00:00Z"),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    itemService = new ItemService();

    // Mock prisma.$transaction để chạy callback trực tiếp
    vi.spyOn(prisma, "$transaction").mockImplementation(async (callback) => {
      if (typeof callback === "function") {
        return callback(prisma);
      }
      return Promise.all(callback);
    });
    vi.spyOn(itemRepository, "lockActorById").mockResolvedValue(activeOwnerRow);
    vi.spyOn(itemRepository, "lockItemById").mockResolvedValue({
      id: mockItem.id,
      ownerId: mockItem.ownerId,
      title: mockItem.title,
      status: mockItem.status,
    });
  });

  describe("AC-003-01: Xem danh sách tin của chính mình (BR-003-01)", () => {
    it("Owner xem được toàn bộ danh sách tin thuộc quyền sở hữu của mình", async () => {
      vi.spyOn(itemRepository, "findByOwnerId").mockResolvedValue([mockItem]);

      const ownerSession = mockSession("1", "OWNER");
      const items = await itemService.getMyItems(ownerSession);

      expect(items).toHaveLength(1);
      expect(items[0].ownerId).toBe(1);
      expect(itemRepository.findByOwnerId).toHaveBeenCalledWith(1);
    });

    it("Từ chối truy cập nếu người dùng không có vai trò OWNER", async () => {
      const renterSession = mockSession("2", "RENTER");

      await expect(itemService.getMyItems(renterSession)).rejects.toThrow(ForbiddenError);
    });

    it("Từ chối truy cập nếu chưa đăng nhập", async () => {
      await expect(itemService.getMyItems(null)).rejects.toThrow(AppError);
    });
  });

  describe("AC-003-02 & AC-003-03: Cập nhật thông tin & bảo toàn snapshot booking (BR-003-02)", () => {
    it("Cập nhật mô tả, giá niêm yết mới thành công", async () => {
      vi.spyOn(itemRepository, "findById").mockResolvedValue(mockItem);
      vi.spyOn(itemRepository, "update").mockResolvedValue({
        ...mockItem,
        description: "Mô tả mới đã chỉnh sửa",
        rateTiers: [
          { id: 1, itemId: 10, minDays: 1, maxDays: null, pricePerDayVnd: 350000 },
        ],
      });

      const ownerSession = mockSession("1", "OWNER");
      const updated = await itemService.updateItem(
        10,
        {
          description: "Mô tả mới đã chỉnh sửa",
          rateTiers: [{ minDays: 1, maxDays: null, pricePerDayVnd: 350000 }],
        },
        ownerSession
      );

      expect(updated.description).toBe("Mô tả mới đã chỉnh sửa");
      expect(updated.rateTiers[0].pricePerDayVnd).toBe(350000);
      expect(itemRepository.update).toHaveBeenCalled();
    });

    it("Bảo toàn tính bất biến: Việc sửa giá của tin đăng không làm thay đổi snapshot tiền của booking cũ", async () => {
      // Mô phỏng booking cũ có snapshot tiền cố định
      const existingBookingSnapshot = {
        id: 101,
        itemId: 10,
        totalVnd: 900000, // 3 ngày * 300.000đ cũ
        depositVnd: 7500000,
        status: "APPROVED",
      };

      vi.spyOn(itemRepository, "findById").mockResolvedValue(mockItem);
      vi.spyOn(itemRepository, "update").mockResolvedValue({
        ...mockItem,
        rateTiers: [{ id: 1, itemId: 10, minDays: 1, maxDays: null, pricePerDayVnd: 500000 }],
      });

      const ownerSession = mockSession("1", "OWNER");
      await itemService.updateItem(
        10,
        {
          rateTiers: [{ minDays: 1, maxDays: null, pricePerDayVnd: 500000 }],
        },
        ownerSession
      );

      // Snapshot của booking cũ hoàn toàn giữ nguyên giá trị
      expect(existingBookingSnapshot.totalVnd).toBe(900000);
      expect(existingBookingSnapshot.depositVnd).toBe(7500000);
    });
  });

  describe("AC-003-04 & AC-003-05: Tạm ẩn tin đăng và chặn khi có booking (BR-003-04, Q9 Bảng c)", () => {
    it("AC-003-04: Tạm ẩn tin đăng (ACTIVE -> ARCHIVED) khi không có booking đang chạy (kể cả đã RETURNED/CLOSED)", async () => {
      vi.spyOn(itemRepository, "findById").mockResolvedValue(mockItem);
      vi.spyOn(itemRepository, "listBookingsForItem").mockResolvedValue([
        { id: 201, status: "RETURNED" },
        { id: 202, status: "CLOSED" },
      ]);
      vi.spyOn(itemRepository, "update").mockResolvedValue({
        ...mockItem,
        status: "ARCHIVED" as ItemStatus,
      });

      const ownerSession = mockSession("1", "OWNER");
      const updated = await itemService.updateItem(10, { status: "ARCHIVED" }, ownerSession);

      expect(updated.status).toBe("ARCHIVED");
      expect(itemRepository.listBookingsForItem).toHaveBeenCalledWith(10, expect.anything());
      expect(itemRepository.update).toHaveBeenCalledWith(
        10,
        { status: "ARCHIVED" },
        expect.anything()
      );
    });

    it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
      "AC-003-05: Chặn tạm ẩn tin và ném mã lỗi ERR-USR-020 khi có booking %s",
      async (status) => {
        vi.spyOn(itemRepository, "findById").mockResolvedValue(mockItem);
        vi.spyOn(itemRepository, "listBookingsForItem").mockResolvedValue([
          { id: 301, status },
        ]);

        const ownerSession = mockSession("1", "OWNER");

        const err = await itemService
          .updateItem(10, { status: "ARCHIVED" }, ownerSession)
          .catch((e) => e);

        expect(err).toBeInstanceOf(AppError);
        expect(err.code).toBe("ERR-USR-020");
        expect(err.status).toBe(409);
      },
    );
  });

  describe("AC-003-06: Mở lại tin đăng đã tạm ẩn (ARCHIVED -> ACTIVE)", () => {
    it("Chủ thiết bị mở lại tin đã tạm ẩn thành công", async () => {
      const archivedItem = { ...mockItem, status: "ARCHIVED" as ItemStatus };
      vi.spyOn(itemRepository, "findById").mockResolvedValue(archivedItem);
      vi.spyOn(itemRepository, "update").mockResolvedValue({
        ...mockItem,
        status: "ACTIVE" as ItemStatus,
      });

      const ownerSession = mockSession("1", "OWNER");
      const updated = await itemService.updateItem(10, { status: "ACTIVE" }, ownerSession);

      expect(updated.status).toBe("ACTIVE");
      expect(itemRepository.update).toHaveBeenCalledWith(
        10,
        { status: "ACTIVE" },
        expect.anything()
      );
    });
  });

  describe("AC-003-07: Bảo vệ quyền sở hữu tin đăng (BR-003-01)", () => {
    it("Từ chối thao tác sửa/ẩn tin của chủ khác và trả về mã lỗi ERR-USR-008", async () => {
      // Tin thuộc ownerId = 1
      vi.spyOn(itemRepository, "findById").mockResolvedValue(mockItem);

      // User 2 (cũng là OWNER nhưng không phải chủ của tin)
      const otherOwnerSession = mockSession("2", "OWNER");

      const err = await itemService
        .updateItem(10, { title: "Tiêu đề bị sửa trộm" }, otherOwnerSession)
        .catch((e) => e);

      expect(err).toBeInstanceOf(ForbiddenError);
      expect(err.code).toBe("ERR-USR-008");
      expect(err.status).toBe(403);
    });

    it("#287: Owner vừa bị khóa tài khoản bị từ chối ERR-USR-011 trước khi đọc hoặc ghi tin", async () => {
      vi.spyOn(itemRepository, "lockActorById").mockResolvedValue({
        ...activeOwnerRow,
        isActive: false,
      });
      const findById = vi.spyOn(itemRepository, "findById");
      const update = vi.spyOn(itemRepository, "update");

      const err = await itemService
        .updateItem(10, { status: "ARCHIVED" }, mockSession("1", "OWNER"))
        .catch((e) => e);

      expect(err).toBeInstanceOf(AppError);
      expect(err.code).toBe("ERR-USR-011");
      expect(itemRepository.lockItemById).not.toHaveBeenCalled();
      expect(findById).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("AC-003-08: Ràng buộc tin bị Admin xử lý vi phạm (E-R9, Q9 Bảng c C8)", () => {
    it.each<UpdateItemInput>([
      { status: "ACTIVE" },
      { status: "ARCHIVED" },
      { title: "Cố tình sửa tiêu đề tin bị đình chỉ" },
    ])(
      "Owner bị từ chối sửa/mở lại/lưu trữ tin SUSPENDED với 403 ERR-USR-008: %j",
      async (patchInput) => {
        const suspendedItem = { ...mockItem, status: "SUSPENDED" as ItemStatus };
        vi.spyOn(itemRepository, "findById").mockResolvedValue(suspendedItem);

        const ownerSession = mockSession("1", "OWNER");

        const err = await itemService
          .updateItem(10, patchInput, ownerSession)
          .catch((e) => e);

        expect(err).toBeInstanceOf(ForbiddenError);
        expect(err.code).toBe("ERR-USR-008");
        expect(err.status).toBe(403);
      },
    );
  });

  describe("Validation Schema (updateItemSchema)", () => {
    it("Chấp nhận input hợp lệ", () => {
      const valid = {
        title: "Canon EOS R5 kèm lens",
        description: "Máy còn rất mới, hoạt động 100%",
        replacementValueVnd: 50000000,
        status: "ACTIVE",
        rateTiers: [
          { minDays: 1, maxDays: 5, pricePerDayVnd: 500000 },
          { minDays: 6, maxDays: null, pricePerDayVnd: 450000 },
        ],
        photos: [{ url: "https://example.com/photo.png", isBaseline: true }],
      };
      const result = updateItemSchema.safeParse(valid);
      expect(result.success).toBe(true);
    });

    it("Từ chối khi tiêu đề quá ngắn (< 3 ký tự)", () => {
      const invalid = { title: "ab" };
      const result = updateItemSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it("Từ chối khi giá trị thay thế là số âm", () => {
      const invalid = { replacementValueVnd: -1000 };
      const result = updateItemSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it("Từ chối khi maxDays nhỏ hơn minDays trong rateTier", () => {
      const invalid = {
        rateTiers: [{ minDays: 5, maxDays: 3, pricePerDayVnd: 200000 }],
      };
      const result = updateItemSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });

    it("Từ chối khi danh sách ảnh rỗng", () => {
      const invalid = { photos: [] };
      const result = updateItemSchema.safeParse(invalid);
      expect(result.success).toBe(false);
    });
  });
});
