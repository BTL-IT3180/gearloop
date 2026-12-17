import type { BookingStatus, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../src/server/db/client";
import { listAdminAuditLogs } from "../src/server/services/admin-audit.service";
import {
  listAdminItems,
  restoreItemListing,
  suspendItemListing,
} from "../src/server/services/admin-item.service";
import { lockUserAccount, unlockUserAccount } from "../src/server/services/admin-user.service";
import { createBookingRequest } from "../src/server/services/booking.service";
import { itemService } from "../src/server/services/item.service";
import {
  getPublicItemDetail,
  searchPublicItems,
} from "../src/server/services/public-item-service";
import { withDepositBooking } from "./helpers/deposit-booking";
import { requireTestDatabaseUrl } from "./helpers/test-database";

function getAdmin(tx: Prisma.TransactionClient) {
  return tx.user.findUniqueOrThrow({
    where: { email: "admin@gearloop.local" },
    select: { id: true, role: true },
  });
}

describe("Admin item suspend/restore and audit trail (E3-F4-T2 & E3-F4-T3)", () => {
  it("suspends ACTIVE item with AuditLog + NTF-013, then restores without notification", async () => {
    await withDepositBooking(async (tx, { ownerId }) => {
      const admin = await getAdmin(tx);
      const item = await tx.item.findFirstOrThrow({
        where: { ownerId, status: "ACTIVE" },
        select: { id: true, title: true },
      });

      const suspendReason = "Tin đăng vi phạm mô tả sai tình trạng thiết bị";
      const suspended = await suspendItemListing(
        admin,
        item.id,
        { reason: suspendReason },
        { tx },
      );

      expect(suspended).toMatchObject({
        id: item.id,
        status: "SUSPENDED",
        lastModeration: {
          action: "item.suspend",
          reason: suspendReason,
          actorId: admin.id,
        },
      });

      const notificationsAfterSuspend = await tx.notification.findMany({
        where: { userId: ownerId, itemId: item.id, code: "NTF-013" },
      });
      expect(notificationsAfterSuspend).toHaveLength(1);

      const suspendAudits = await tx.auditLog.findMany({
        where: {
          entity: "Item",
          entityId: String(item.id),
          action: "item.suspend",
        },
      });
      expect(suspendAudits).toHaveLength(1);
      expect(suspendAudits[0]).toMatchObject({
        actorId: admin.id,
        detail: {
          reason: suspendReason,
          previousStatus: "ACTIVE",
          nextStatus: "SUSPENDED",
          ownerId,
        },
      });

      // Suspending an already SUSPENDED item throws ERR-SYS-002
      await expect(
        suspendItemListing(
          admin,
          item.id,
          { reason: "Ẩn lặp lại tin đăng đã bị tạm ẩn" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });

      const restoreReason = "Chủ thiết bị đã chỉnh sửa mô tả đúng quy định";
      const restored = await restoreItemListing(
        admin,
        item.id,
        { reason: restoreReason },
        { tx },
      );
      expect(restored).toMatchObject({
        id: item.id,
        status: "ACTIVE",
        lastModeration: {
          action: "item.restore",
          reason: restoreReason,
          actorId: admin.id,
        },
      });

      // BR-013-05: bỏ ẩn không phát thông báo mới
      expect(
        await tx.notification.count({
          where: { userId: ownerId, itemId: item.id },
        }),
      ).toBe(1);

      const auditTrail = await listAdminAuditLogs(
        admin,
        { scope: "moderation", entity: "Item", limit: 20 },
        { tx },
      );
      expect(auditTrail).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: "item.suspend",
            entity: "Item",
            entityId: String(item.id),
            actorId: admin.id,
            reason: suspendReason,
            previousStatus: "ACTIVE",
            nextStatus: "SUSPENDED",
          }),
          expect.objectContaining({
            action: "item.restore",
            entity: "Item",
            entityId: String(item.id),
            actorId: admin.id,
            reason: restoreReason,
            previousStatus: "SUSPENDED",
            nextStatus: "ACTIVE",
          }),
        ]),
      );

      // Restoring an ACTIVE item throws ERR-SYS-002
      await expect(
        restoreItemListing(
          admin,
          item.id,
          { reason: "Bỏ ẩn tin đang ở trạng thái mở" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });
    });
  });

  it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
    "blocks suspending item with ERR-USR-020 when active %s booking exists (B1-B3)",
    async (status: BookingStatus) => {
      await withDepositBooking(async (tx, { bookingId, ownerId }) => {
        const admin = await getAdmin(tx);
        const booking = await tx.booking.update({
          where: { id: bookingId },
          data: { status },
          select: { itemId: true },
        });

        await expect(
          suspendItemListing(
            admin,
            booking.itemId,
            { reason: "Ẩn tin đăng đang có lượt thuê dở dang" },
            { tx },
          ),
        ).rejects.toMatchObject({ code: "ERR-USR-020", status: 409 });

        expect(
          await tx.item.findUniqueOrThrow({
            where: { id: booking.itemId },
            select: { status: true },
          }),
        ).toEqual({ status: "ACTIVE" });

        expect(
          await tx.notification.count({
            where: { userId: ownerId, itemId: booking.itemId, code: "NTF-013" },
          }),
        ).toBe(0);

        expect(
          await tx.auditLog.count({
            where: {
              entity: "Item",
              entityId: String(booking.itemId),
              action: "item.suspend",
            },
          }),
        ).toBe(0);

        const items = await listAdminItems(admin, { tx });
        const targetView = items.find((i) => i.id === booking.itemId);
        expect(targetView?.activeBookings).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: bookingId, status }),
          ]),
        );
      });
    },
  );

  it.each(["CANCELLED", "RETURNED", "CLOSED", "RESOLVED"] as const)(
    "allows suspending item when booking is in non-blocking status %s (B4-B7)",
    async (status: BookingStatus) => {
      await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
        const admin = await getAdmin(tx);
        const booking = await tx.booking.update({
          where: { id: bookingId },
          data: { status },
          select: { itemId: true },
        });

        if (status === "RETURNED") {
          await tx.depositLedger.create({
            data: {
              bookingId,
              type: "DEPOSIT_HELD",
              amountVnd: 1_000,
              eventKey: `booking:${bookingId}:hold`,
              reason: "Cọc chưa quyết toán",
              createdById: renterId,
            },
          });
          await tx.damageClaim.create({
            data: {
              bookingId,
              openedById: ownerId,
              status: "UNDER_REVIEW",
              reason: "Khiếu nại đang xem xét không chặn đình chỉ tin",
              amountRequestedVnd: 300,
            },
          });
        }

        const suspended = await suspendItemListing(
          admin,
          booking.itemId,
          { reason: "Ẩn tin sau khi thiết bị đã trả hoặc lượt thuê kết thúc" },
          { tx },
        );
        expect(suspended.status).toBe("SUSPENDED");
        expect(suspended.activeBookings).toEqual([]);
      });
    },
  );

  it("enforces RBAC on item moderation and audit logs, validates reason/ARCHIVED/missing item", async () => {
    await withDepositBooking(async (tx, { ownerId, renterId }) => {
      const admin = await getAdmin(tx);
      const item = await tx.item.findFirstOrThrow({
        where: { ownerId, status: "ACTIVE" },
        select: { id: true },
      });

      await expect(listAdminItems(null, { tx })).rejects.toMatchObject({
        code: "ERR-SYS-003",
        status: 401,
      });
      await expect(
        suspendItemListing(
          { id: ownerId, role: "OWNER" },
          item.id,
          { reason: "Chủ đồ không thể gọi thao tác admin" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
      await expect(
        listAdminAuditLogs({ id: renterId, role: "RENTER" }, {}, { tx }),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

      await expect(
        suspendItemListing(admin, item.id, { reason: "ngắn" }, { tx }),
      ).rejects.toMatchObject({ code: "ERR-USR-023", status: 400 });

      await expect(
        suspendItemListing(
          admin,
          999_999,
          { reason: "Tin đăng không tồn tại trên hệ thống" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

      await tx.item.update({
        where: { id: item.id },
        data: { status: "ARCHIVED" },
      });
      await expect(
        restoreItemListing(
          admin,
          item.id,
          { reason: "Không được khôi phục tin do chủ tự lưu trữ" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });

      // Also verify listAdminAuditLogs returns user lock/unlock entries
      const huy = await tx.user.findUniqueOrThrow({
        where: { email: "huy@gearloop.local" },
        select: { id: true },
      });
      await lockUserAccount(
        admin,
        huy.id,
        { reason: "Kiểm tra đồng bộ nhật ký kiểm toán người dùng" },
        { tx },
      );
      await unlockUserAccount(
        admin,
        huy.id,
        { reason: "Hoàn tất kiểm tra nhật ký mở khóa người dùng" },
        { tx },
      );
      const userAudits = await listAdminAuditLogs(
        admin,
        { scope: "moderation", entity: "User", limit: 10 },
        { tx },
      );
      expect(userAudits).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            action: "user.lock",
            entity: "User",
            entityId: String(huy.id),
          }),
          expect.objectContaining({
            action: "user.unlock",
            entity: "User",
            entityId: String(huy.id),
          }),
        ]),
      );
    });
  });

  it("hides SUSPENDED item from public search/detail, blocks bookings and owner unhide, then restores visibility", async () => {
    requireTestDatabaseUrl();
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@gearloop.local" },
      select: { id: true, role: true },
    });
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: "mai@gearloop.local" },
      select: { id: true },
    });
    const renter = await prisma.user.findUniqueOrThrow({
      where: { email: "an@gearloop.local" },
      select: { id: true },
    });
    const category = await prisma.category.findFirstOrThrow({
      select: { id: true },
    });

    const uniqueTitle = `E3-F4 Temp Gear ${randomUUID()}`;
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const tempItem = await prisma.item.create({
      data: {
        ownerId: owner.id,
        categoryId: category.id,
        title: uniqueTitle,
        description: "Temporary item for E3-F4-T2 visibility verification",
        replacementValueVnd: 10_000_000,
        status: "ACTIVE",
        rateTiers: {
          create: [{ minDays: 1, maxDays: null, pricePerDayVnd: 200_000 }],
        },
        depositPolicy: { create: { percent: 30 } },
        photos: { create: [{ url: "/uploads/temp.jpg", isBaseline: true }] },
        calendarDays: {
          create: [{ date: new Date(`${tomorrow}T00:00:00.000Z`), kind: "FREE" }],
        },
      },
      select: { id: true },
    });

    try {
      const beforeSuspend = await searchPublicItems({
        q: uniqueTitle,
        sort: "newest",
        page: 1,
        pageSize: 12,
      });
      expect(beforeSuspend.items.some((i) => i.id === tempItem.id)).toBe(true);

      await suspendItemListing(admin, tempItem.id, {
        reason: "Tạm ẩn thiết bị để kiểm tra chặn tìm kiếm và đặt thuê",
      });

      const duringSuspend = await searchPublicItems({
        q: uniqueTitle,
        sort: "newest",
        page: 1,
        pageSize: 12,
      });
      expect(duringSuspend.items.some((i) => i.id === tempItem.id)).toBe(false);

      await expect(getPublicItemDetail(tempItem.id)).rejects.toMatchObject({
        code: "ERR-USR-004",
        status: 404,
      });

      await expect(
        createBookingRequest(
          { id: renter.id, role: "RENTER" },
          { itemId: tempItem.id, startDate: tomorrow, endDate: tomorrow },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

      // Q9 (Bảng c C8 / AC-003-08): Owner không thể tự bỏ ẩn tin bị Admin đình chỉ -> 403 ERR-USR-008
      await expect(
        itemService.updateItem(
          tempItem.id,
          { status: "ACTIVE" },
          { user: { id: String(owner.id), role: "OWNER" } },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

      await restoreItemListing(admin, tempItem.id, {
        reason: "Khôi phục hiển thị công khai sau khi hoàn tất kiểm tra",
      });

      const afterRestore = await searchPublicItems({
        q: uniqueTitle,
        sort: "newest",
        page: 1,
        pageSize: 12,
      });
      expect(afterRestore.items.some((i) => i.id === tempItem.id)).toBe(true);
      await expect(getPublicItemDetail(tempItem.id)).resolves.toMatchObject({
        id: tempItem.id,
        title: uniqueTitle,
      });
    } finally {
      await prisma.notification.deleteMany({ where: { itemId: tempItem.id } });
      await prisma.calendarDay.deleteMany({ where: { itemId: tempItem.id } });
      await prisma.rateTier.deleteMany({ where: { itemId: tempItem.id } });
      await prisma.depositPolicy.deleteMany({ where: { itemId: tempItem.id } });
      await prisma.itemPhoto.deleteMany({ where: { itemId: tempItem.id } });
      await prisma.item.delete({ where: { id: tempItem.id } });
    }
  });
});
