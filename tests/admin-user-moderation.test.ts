import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import type { BookingStatus, Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  authorizeCredentials,
  LockedAccountError,
} from "../src/features/auth/credentials";
import { validateSessionToken } from "../src/features/auth/session-token";
import { prisma } from "../src/server/db/client";
import {
  listAdminUsers,
  lockUserAccount,
  unlockUserAccount,
} from "../src/server/services/admin-user.service";
import { HOUR_MS } from "../src/server/utils/claim-window";
import { withDepositBooking } from "./helpers/deposit-booking";
import { requireTestDatabaseUrl } from "./helpers/test-database";

function getAdmin(tx: Prisma.TransactionClient) {
  return tx.user.findUniqueOrThrow({
    where: { email: "admin@gearloop.local" },
    select: { id: true, role: true },
  });
}

describe("Admin user lock/unlock moderation (E3-F4-T1)", () => {
  it("locks ACTIVE user, writes AuditLog + NTF-012, then unlocks without emitting notification", async () => {
    await withDepositBooking(async (tx, { ownerId }) => {
      const admin = await getAdmin(tx);
      const huy = await tx.user.findUniqueOrThrow({
        where: { email: "huy@gearloop.local" },
        select: { id: true, role: true, isActive: true },
      });
      expect(huy.isActive).toBe(true);

      const lockReason = "Người dùng vi phạm quy định bàn giao thiết bị";
      const locked = await lockUserAccount(
        admin,
        huy.id,
        { reason: lockReason },
        { tx },
      );

      expect(locked).toMatchObject({
        id: huy.id,
        isActive: false,
        status: "LOCKED",
        lastModeration: {
          action: "user.lock",
          reason: lockReason,
          actorId: admin.id,
        },
      });

      const dbAfterLock = await tx.user.findUniqueOrThrow({
        where: { id: huy.id },
        select: { isActive: true },
      });
      expect(dbAfterLock.isActive).toBe(false);

      const notificationsAfterLock = await tx.notification.findMany({
        where: { userId: huy.id, code: "NTF-012" },
      });
      expect(notificationsAfterLock).toHaveLength(1);

      const lockAudits = await tx.auditLog.findMany({
        where: {
          entity: "User",
          entityId: String(huy.id),
          action: "user.lock",
        },
      });
      expect(lockAudits).toHaveLength(1);
      expect(lockAudits[0]).toMatchObject({
        actorId: admin.id,
        detail: {
          reason: lockReason,
          previousStatus: "ACTIVE",
          nextStatus: "LOCKED",
        },
      });

      // Locking an already locked account fails with ERR-SYS-002
      await expect(
        lockUserAccount(admin, huy.id, { reason: "Khóa lặp lại tài khoản" }, { tx }),
      ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });

      const unlockReason = "Đã xác minh và khắc phục vi phạm đầy đủ";
      const unlocked = await unlockUserAccount(
        admin,
        huy.id,
        { reason: unlockReason },
        { tx },
      );
      expect(unlocked).toMatchObject({
        id: huy.id,
        isActive: true,
        status: "ACTIVE",
        lastModeration: {
          action: "user.unlock",
          reason: unlockReason,
          actorId: admin.id,
        },
      });

      const notificationsAfterUnlock = await tx.notification.findMany({
        where: { userId: huy.id },
      });
      // BR-013-05: mở khóa không phát thông báo riêng
      expect(notificationsAfterUnlock).toHaveLength(1);

      const unlockAudits = await tx.auditLog.findMany({
        where: {
          entity: "User",
          entityId: String(huy.id),
          action: "user.unlock",
        },
      });
      expect(unlockAudits).toHaveLength(1);
      expect(unlockAudits[0]).toMatchObject({
        actorId: admin.id,
        detail: {
          reason: unlockReason,
          previousStatus: "LOCKED",
          nextStatus: "ACTIVE",
        },
      });

      // Unlocking an already ACTIVE user fails with ERR-SYS-002
      await expect(
        unlockUserAccount(
          admin,
          ownerId,
          { reason: "Mở khóa tài khoản đang hoạt động" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-SYS-002", status: 409 });
    });
  });

  it.each(["DEPOSIT_HELD", "APPROVED", "PICKED_UP", "RETURN_PENDING"] as const)(
    "blocks locking renter and owner with ERR-USR-024 when active %s booking exists",
    async (status: BookingStatus) => {
      await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
        const admin = await getAdmin(tx);
        await tx.booking.update({
          where: { id: bookingId },
          data: { status },
        });

        const reason = "Tài khoản có dấu hiệu vi phạm cần khóa";

        for (const targetId of [renterId, ownerId]) {
          await expect(
            lockUserAccount(admin, targetId, { reason }, { tx }),
          ).rejects.toMatchObject({ code: "ERR-USR-024", status: 409 });

          expect(
            await tx.user.findUniqueOrThrow({
              where: { id: targetId },
              select: { isActive: true },
            }),
          ).toEqual({ isActive: true });

          expect(
            await tx.notification.count({
              where: { userId: targetId, code: "NTF-012" },
            }),
          ).toBe(0);

          expect(
            await tx.auditLog.count({
              where: {
                entity: "User",
                entityId: String(targetId),
                action: "user.lock",
              },
            }),
          ).toBe(0);
        }

        const users = await listAdminUsers(admin, { tx });
        const renterView = users.find((u) => u.id === renterId);
        const ownerView = users.find((u) => u.id === ownerId);
        expect(renterView?.activeBookings).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: bookingId,
              status,
              userRoleInBooking: "RENTER",
            }),
          ]),
        );
        expect(ownerView?.activeBookings).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: bookingId,
              status,
              userRoleInBooking: "OWNER",
            }),
          ]),
        );
      });
    },
  );

  it("blocks locking renter and owner with ERR-USR-024 when RETURNED booking is within claim_window_hours with unsettled DEPOSIT_HELD (A4), and allows once expired without open claim", async () => {
    await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
      const admin = await getAdmin(tx);
      const updatedBooking = await tx.booking.update({
        where: { id: bookingId },
        data: { status: "RETURNED" },
        select: { returnedAt: true },
      });
      const returnedAt = updatedBooking.returnedAt!;
      await tx.depositLedger.create({
        data: {
          bookingId,
          type: "DEPOSIT_HELD",
          amountVnd: 1_000,
          eventKey: `booking:${bookingId}:hold`,
          reason: "Giữ cọc chờ hết cửa sổ 48h",
          createdById: renterId,
        },
      });

      const withinWindowNow = new Date(returnedAt.getTime() + 48 * HOUR_MS - 1_000);
      const reason = "Khóa tài khoản khi lượt thuê RETURNED chưa quyết toán cọc";
      for (const targetId of [renterId, ownerId]) {
        await expect(
          lockUserAccount(admin, targetId, { reason }, { tx, now: withinWindowNow }),
        ).rejects.toMatchObject({ code: "ERR-USR-024", status: 409 });

        expect(
          await tx.user.findUniqueOrThrow({
            where: { id: targetId },
            select: { isActive: true },
          }),
        ).toEqual({ isActive: true });
        expect(
          await tx.notification.count({
            where: { userId: targetId, code: "NTF-012" },
          }),
        ).toBe(0);
        expect(
          await tx.auditLog.count({
            where: {
              entity: "User",
              entityId: String(targetId),
              action: "user.lock",
            },
          }),
        ).toBe(0);
      }

      // Quá hạn claim_window_hours (>= 48h) và không có claim OPEN/UNDER_REVIEW -> cho phép khóa (tránh kẹt vĩnh viễn)
      const expiredWindowNow = new Date(returnedAt.getTime() + 48 * HOUR_MS);
      const lockedAfterExpiry = await lockUserAccount(
        admin,
        renterId,
        { reason: "Khóa sau khi đã quá hạn khiếu nại 48 giờ không có claim" },
        { tx, now: expiredWindowNow },
      );
      expect(lockedAfterExpiry.isActive).toBe(false);
      expect(lockedAfterExpiry.activeBookings).toEqual([]);
    });
  });

  it.each(["OPEN", "UNDER_REVIEW"] as const)(
    "blocks locking renter and owner with ERR-USR-024 when RETURNED booking has %s DamageClaim (A6/A7)",
    async (claimStatus) => {
      await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
        const admin = await getAdmin(tx);
        await tx.booking.update({
          where: { id: bookingId },
          data: { status: "RETURNED" },
        });
        await tx.damageClaim.create({
          data: {
            bookingId,
            openedById: ownerId,
            status: claimStatus,
            reason: "Thiết bị bị trầy xước khi bàn giao trả",
            amountRequestedVnd: 400,
          },
        });

        for (const targetId of [renterId, ownerId]) {
          await expect(
            lockUserAccount(
              admin,
              targetId,
              { reason: "Khóa tài khoản trong lúc còn khiếu nại chưa phân xử" },
              { tx },
            ),
          ).rejects.toMatchObject({ code: "ERR-USR-024", status: 409 });

          expect(
            await tx.notification.count({
              where: { userId: targetId, code: "NTF-012" },
            }),
          ).toBe(0);
        }
      });
    },
  );

  it.each(["CANCELLED", "CLOSED", "RESOLVED"] as const)(
    "allows locking user when booking is settled in terminal status %s (A8)",
    async (status: BookingStatus) => {
      await withDepositBooking(async (tx, { bookingId, ownerId, renterId }) => {
        const admin = await getAdmin(tx);
        await tx.depositLedger.createMany({
          data: [
            {
              bookingId,
              type: "DEPOSIT_HELD",
              amountVnd: 1_000,
              eventKey: `booking:${bookingId}:hold`,
              reason: "Giữ cọc",
              createdById: renterId,
            },
            {
              bookingId,
              type: "RELEASE",
              amountVnd: 1_000,
              eventKey: `booking:${bookingId}:settle`,
              reason: "Hoàn cọc tất toán",
              createdById: admin.id,
            },
          ],
        });
        if (status === "RESOLVED") {
          await tx.damageClaim.create({
            data: {
              bookingId,
              openedById: ownerId,
              status: "RESOLVED",
              reason: "Đã phân xử xong",
              amountRequestedVnd: 500,
              amountAwardedVnd: 0,
              resolvedById: admin.id,
              resolvedAt: new Date(),
            },
          });
        }
        await tx.booking.update({
          where: { id: bookingId },
          data: { status },
        });

        const locked = await lockUserAccount(
          admin,
          renterId,
          { reason: "Khóa sau khi lượt thuê đã quyết toán hoàn toàn" },
          { tx },
        );
        expect(locked.isActive).toBe(false);
        expect(locked.activeBookings).toEqual([]);
      });
    },
  );

  it("enforces RBAC, self-lock prevention, missing users, and reason validation", async () => {
    await withDepositBooking(async (tx, { ownerId, renterId }) => {
      const admin = await getAdmin(tx);

      await expect(listAdminUsers(null, { tx })).rejects.toMatchObject({
        code: "ERR-SYS-003",
        status: 401,
      });
      await expect(
        listAdminUsers({ id: ownerId, role: "OWNER" }, { tx }),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });
      await expect(
        lockUserAccount(
          { id: renterId, role: "RENTER" },
          ownerId,
          { reason: "Lý do hợp lệ nhưng sai quyền" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

      await expect(
        lockUserAccount(
          admin,
          admin.id,
          { reason: "Không thể tự khóa tài khoản admin" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-008", status: 403 });

      await expect(
        lockUserAccount(
          admin,
          999_999,
          { reason: "Người dùng không tồn tại trên hệ thống" },
          { tx },
        ),
      ).rejects.toMatchObject({ code: "ERR-USR-004", status: 404 });

      await expect(
        lockUserAccount(admin, renterId, { reason: "   " }, { tx }),
      ).rejects.toMatchObject({ code: "ERR-USR-023", status: 400 });
    });
  });

  it("blocks login (ERR-USR-011) and invalidates JWT session after lock, then restores access on unlock", async () => {
    requireTestDatabaseUrl();
    const admin = await prisma.user.findUniqueOrThrow({
      where: { email: "admin@gearloop.local" },
      select: { id: true, role: true },
    });

    const email = `lock-test-${randomUUID()}@example.test`;
    const password = randomUUID();
    const tempUser = await prisma.user.create({
      data: {
        email,
        fullName: "Temp Lock Test User",
        passwordHash: await bcrypt.hash(password, 4),
        role: "RENTER",
        isActive: true,
      },
      select: { id: true },
    });

    try {
      const signedIn = await authorizeCredentials({ email, password });
      expect(signedIn).toMatchObject({ id: String(tempUser.id), role: "RENTER" });

      const activeJwt = await validateSessionToken(
        { sub: String(tempUser.id) },
        true,
      );
      expect(activeJwt).not.toBeNull();

      await lockUserAccount(admin, tempUser.id, {
        reason: "Khóa tạm thời để kiểm tra chặn phiên đăng nhập",
      });

      await expect(authorizeCredentials({ email, password })).rejects.toBeInstanceOf(
        LockedAccountError,
      );
      expect(await validateSessionToken(activeJwt!, false)).toBeNull();

      await unlockUserAccount(admin, tempUser.id, {
        reason: "Mở khóa lại sau khi kiểm tra hoàn tất",
      });

      await expect(authorizeCredentials({ email, password })).resolves.toMatchObject({
        id: String(tempUser.id),
      });
    } finally {
      await prisma.notification.deleteMany({ where: { userId: tempUser.id } });
      await prisma.user.delete({ where: { id: tempUser.id } });
    }
  });
});
