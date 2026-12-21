import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../src/lib/error-catalog";
import {
  ACTIVE_NOTIFICATION_CODES,
  formatNotification,
  isActiveNotificationCode,
  type NotificationRecord,
} from "../src/lib/notifications";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  create: vi.fn(),
  createMany: vi.fn(),
  listByUser: vi.fn(),
  countUnreadByUser: vi.fn(),
  findById: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("../src/server/repositories/notification.repository", () => ({
  notificationRepository: {
    create: mocks.create,
    createMany: mocks.createMany,
    listByUser: mocks.listByUser,
    countUnreadByUser: mocks.countUnreadByUser,
    findById: mocks.findById,
    markAsRead: mocks.markAsRead,
    markAllAsRead: mocks.markAllAsRead,
  },
}));

import { GET as getNotifications } from "../src/app/api/notifications/route";
import { POST as postMarkRead } from "../src/app/api/notifications/[id]/read/route";
import { POST as postMarkAllRead } from "../src/app/api/notifications/read-all/route";
import {
  emitNotification,
  emitNotifications,
} from "../src/server/services/notification.service";

function makeRecord(
  overrides: Partial<NotificationRecord> = {},
): NotificationRecord {
  return {
    id: 101,
    userId: 2,
    code: "NTF-001",
    bookingId: 55,
    itemId: 9,
    readAt: null,
    createdAt: new Date("2026-11-30T08:00:00.000Z"),
    booking: {
      id: 55,
      status: "DEPOSIT_HELD",
      startDate: new Date("2026-12-05T00:00:00.000Z"),
      endDate: new Date("2026-12-07T00:00:00.000Z"),
      totalVnd: 900_000,
      depositVnd: 3_000_000,
      rentalRefundPolicyVnd: 0,
      renter: { id: 4, fullName: "Nguyễn Văn An" },
      item: { id: 9, title: "Sony A7 III", status: "ACTIVE" },
    },
    item: { id: 9, title: "Sony A7 III", status: "ACTIVE" },
    ...overrides,
  };
}

const routeContext = (params: Record<string, string> = {}) => ({
  params: Promise.resolve(params),
});

describe("Notification formatter & B3 catalog", () => {
  it("supports all 13 active codes (12 B3 + NTF-014) and excludes NTF-004", () => {
    expect(ACTIVE_NOTIFICATION_CODES).toHaveLength(13);
    expect(isActiveNotificationCode("NTF-004")).toBe(false);
    expect(isActiveNotificationCode("NTF-999")).toBe(false);

    for (const code of ACTIVE_NOTIFICATION_CODES) {
      expect(isActiveNotificationCode(code)).toBe(true);
      const view = formatNotification(makeRecord({ code }));
      expect(view.code).toBe(code);
      expect(view.title.length).toBeGreaterThan(0);
      expect(view.message.length).toBeGreaterThan(0);
    }

    expect(() =>
      formatNotification(makeRecord({ code: "NTF-004" })),
    ).toThrow("Unsupported notification code");
  });

  it("AC-006-01/02: formats NTF-001 as actionable and links directly to /requests#booking-<id> for item owner", () => {
    const view = formatNotification(
      makeRecord({
        userId: 2,
        booking: { ...makeRecord().booking!, item: { id: 9, title: "Sony A7 III", status: "ACTIVE", ownerId: 2 } },
      }),
    );
    expect(view.title).toContain("Chờ duyệt");
    expect(view.message).toContain("Nguyễn Văn An");
    expect(view.message).toContain("Sony A7 III");
    expect(view.message).toContain("05/12/2026 – 07/12/2026");
    expect(view.isActionable).toBe(true);
    expect(view.href).toBe("/requests#booking-55");
    expect(view.currentBookingStatus).toBe("DEPOSIT_HELD");
    expect(view.isRead).toBe(false);
  });

  it("shows non-actionable status when NTF-001 recipient is no longer the item owner", () => {
    const view = formatNotification(
      makeRecord({
        userId: 2,
        booking: { ...makeRecord().booking!, item: { id: 9, title: "Sony A7 III", status: "ACTIVE", ownerId: 99 } },
      }),
    );
    expect(view.isActionable).toBe(false);
    expect(view.href).toBe("/notifications?selected=101");
    expect(view.message).toContain("không còn quyền xử lý");
  });

  it("AC-014-03: formats NTF-014 dynamically from current item status", () => {
    const activeView = formatNotification(
      makeRecord({
        code: "NTF-014",
        bookingId: null,
        booking: null,
        itemId: 9,
        item: { id: 9, title: "Sony A7 III", status: "ACTIVE" },
      }),
    );
    expect(activeView.title).toContain("tìm kiếm đã lưu");
    expect(activeView.message).toContain("Sony A7 III");
    expect(activeView.message).toContain("Vui lòng kiểm tra lịch còn trống trước khi đặt thuê.");
    expect(activeView.href).toBe("/items/9");
    expect(activeView.isActionable).toBe(true);

    const hiddenView = formatNotification(
      makeRecord({
        code: "NTF-014",
        bookingId: null,
        booking: null,
        itemId: 9,
        item: { id: 9, title: "Sony A7 III", status: "SUSPENDED" },
      }),
    );
    expect(hiddenView.message).toContain("Bị tạm khóa");
    expect(hiddenView.href).toBe("/items/9");
    expect(hiddenView.isActionable).toBe(false);
  });

  it("AC-006-03: dynamically reflects CANCELLED status when booking was cancelled before read", () => {
    const record = makeRecord();
    const cancelled = formatNotification({
      ...record,
      booking: { ...record.booking!, status: "CANCELLED" },
    });
    expect(cancelled.currentBookingStatus).toBe("CANCELLED");
    expect(cancelled.currentBookingStatusLabel).toBe("Đã hủy");
    expect(cancelled.title).toContain("Đã hủy");
    expect(cancelled.message).toContain("Đã hủy");
    expect(cancelled.href).toBe("/notifications?selected=101");
    expect(cancelled.isActionable).toBe(false);
  });

  it.each(["NTF-003", "NTF-009", "NTF-011"])("%s does not promise a refund for a booking without a deposit", (code) => {
    const view = formatNotification(makeRecord({
      code,
      booking: {
        ...makeRecord().booking!,
        depositVnd: 0,
        status: code === "NTF-003" ? "CANCELLED" : code === "NTF-009" ? "CLOSED" : "RESOLVED",
        claims: code === "NTF-011" ? [{ id: 7, status: "RESOLVED", amountAwardedVnd: 0 }] : [],
      },
    }));
    expect(`${view.title} ${view.message}`).not.toMatch(/hoàn lại tiền cọc/i);
  });

  it("NTF-011 includes claim resolutionReason when present and omits it when absent", () => {
    const withReason = formatNotification(
      makeRecord({
        code: "NTF-011",
        booking: {
          ...makeRecord().booking!,
          status: "RESOLVED",
          claims: [{ id: 7, status: "RESOLVED", amountAwardedVnd: 500_000, resolutionReason: "Trầy ống kính theo ảnh trả" }],
        },
      }),
    );
    expect(withReason.href).toBe("/bookings/55/handover");
    expect(withReason.message).toContain("Trừ cọc 500.000 ₫, hoàn lại tiền cọc 2.500.000 ₫.");
    expect(withReason.message).toContain("Lý do phân xử: Trầy ống kính theo ảnh trả.");

    const withoutReason = formatNotification(
      makeRecord({
        code: "NTF-011",
        booking: {
          ...makeRecord().booking!,
          status: "RESOLVED",
          claims: [{ id: 7, status: "RESOLVED", amountAwardedVnd: 500_000, resolutionReason: null }],
        },
      }),
    );
    expect(withoutReason.message).not.toContain("Lý do phân xử");
  });

  it("NTF-006 explains the simulated rent refund and issued voucher", () => {
    const view = formatNotification(
      makeRecord({
        code: "NTF-006",
        booking: {
          ...makeRecord().booking!,
          status: "CANCELLED",
          rentalRefundPolicyVnd: 900_000,
        },
      }),
    );

    expect(view.title).toBe("Chủ thiết bị đã hủy đơn thuê");
    expect(view.message).toContain("900.000 ₫");
    expect(view.message).toContain("mô phỏng");
    expect(view.message).toContain("Voucher 10%");
  });

  it("links NTF-013 directly to /my-items with live item status", () => {
    const view = formatNotification(
      makeRecord({
        code: "NTF-013",
        bookingId: null,
        booking: null,
        item: { id: 9, title: "Sony A7 III", status: "SUSPENDED" },
      }),
    );
    expect(view.href).toBe("/my-items");
    expect(view.message).toContain("Bị tạm khóa");
  });
});

describe("Transactional emission helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("emits a valid notification using the caller's transaction client", async () => {
    const fakeTx = {} as Parameters<typeof emitNotification>[0];
    mocks.create.mockResolvedValueOnce(makeRecord());

    const result = await emitNotification(fakeTx, {
      userId: 2,
      code: "NTF-001",
      bookingId: 55,
      itemId: 9,
    });

    expect(mocks.create).toHaveBeenCalledWith(fakeTx, {
      userId: 2,
      code: "NTF-001",
      bookingId: 55,
      itemId: 9,
    });
    expect(result.code).toBe("NTF-001");
  });

  it("rejects NTF-004 before writing to the repository", async () => {
    const fakeTx = {} as Parameters<typeof emitNotification>[0];
    await expect(
      emitNotification(fakeTx, {
        userId: 2,
        code: "NTF-004" as never,
      }),
    ).rejects.toThrow("Invalid or inactive notification code");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("supports multi-recipient batch emission in one transaction", async () => {
    const fakeTx = {} as Parameters<typeof emitNotifications>[0];
    mocks.createMany.mockResolvedValueOnce(2);

    const count = await emitNotifications(fakeTx, [
      { userId: 2, code: "NTF-009", bookingId: 55, itemId: 9 },
      { userId: 4, code: "NTF-009", bookingId: 55, itemId: 9 },
    ]);

    expect(count).toBe(2);
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });
});

describe("Notification API routes & RBAC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401 ERR-SYS-003", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    const listRes = await getNotifications(
      new Request("http://localhost/api/notifications"),
      routeContext(),
    );
    expect(listRes.status).toBe(401);
    expect(await listRes.json()).toEqual({
      error: errorMessage("ERR-SYS-003"),
      code: "ERR-SYS-003",
    });

    const readRes = await postMarkRead(
      new Request("http://localhost/api/notifications/101/read", {
        method: "POST",
      }),
      routeContext({ id: "101" }),
    );
    expect(readRes.status).toBe(401);

    const allRes = await postMarkAllRead(
      new Request("http://localhost/api/notifications/read-all", {
        method: "POST",
      }),
      routeContext(),
    );
    expect(allRes.status).toBe(401);

    expect(mocks.listByUser).not.toHaveBeenCalled();
    expect(mocks.findById).not.toHaveBeenCalled();
    expect(mocks.markAllAsRead).not.toHaveBeenCalled();
  });

  it("BR-006-02: lists only the signed-in user's notifications without re-emitting", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: 2,
      role: "OWNER",
      email: "mai@gearloop.local",
      name: "Mai",
    });
    mocks.listByUser.mockResolvedValueOnce([makeRecord()]);
    mocks.countUnreadByUser.mockResolvedValueOnce(1);

    const res = await getNotifications(
      new Request("http://localhost/api/notifications?limit=100&unreadOnly=true"),
      routeContext(),
    );

    expect(res.status).toBe(200);
    expect(mocks.listByUser).toHaveBeenCalledWith(2, {
      limit: 50,
      unreadOnly: true,
    });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.createMany).not.toHaveBeenCalled();

    const body = await res.json();
    expect(body.data.unreadCount).toBe(1);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].code).toBe("NTF-001");
  });

  it("marks own notification as read and keeps mark-read idempotent", async () => {
    const owner = {
      id: 2,
      role: "OWNER" as const,
      email: "mai@gearloop.local",
      name: "Mai",
    };
    const readTimestamp = new Date("2026-11-30T09:00:00.000Z");

    mocks.getCurrentUser.mockResolvedValueOnce(owner);
    mocks.findById.mockResolvedValueOnce(makeRecord({ readAt: null }));
    mocks.markAsRead.mockResolvedValueOnce(
      makeRecord({ readAt: readTimestamp }),
    );
    mocks.countUnreadByUser.mockResolvedValueOnce(0);

    const first = await postMarkRead(
      new Request("http://localhost/api/notifications/101/read", {
        method: "POST",
      }),
      routeContext({ id: "101" }),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.data.notification.isRead).toBe(true);
    expect(firstBody.data.unreadCount).toBe(0);
    expect(mocks.markAsRead).toHaveBeenCalledTimes(1);
    expect(mocks.markAsRead).toHaveBeenCalledWith(101, expect.any(Date), 2);

    // Calling again on already-read notification does not call markAsRead again.
    mocks.getCurrentUser.mockResolvedValueOnce(owner);
    mocks.findById.mockResolvedValueOnce(makeRecord({ readAt: readTimestamp }));
    mocks.countUnreadByUser.mockResolvedValueOnce(0);

    const second = await postMarkRead(
      new Request("http://localhost/api/notifications/101/read", {
        method: "POST",
      }),
      routeContext({ id: "101" }),
    );
    expect(second.status).toBe(200);
    expect(mocks.markAsRead).toHaveBeenCalledTimes(1);
  });

  it("forbids marking another user's notification as read (even for ADMIN)", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: 1,
      role: "ADMIN",
      email: "admin@gearloop.local",
      name: "Quản trị viên",
    });
    mocks.findById.mockResolvedValueOnce(makeRecord({ userId: 2 }));

    const res = await postMarkRead(
      new Request("http://localhost/api/notifications/101/read", {
        method: "POST",
      }),
      routeContext({ id: "101" }),
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: errorMessage("ERR-USR-008"),
      code: "ERR-USR-008",
    });
    expect(mocks.markAsRead).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid notification id and 404 when missing", async () => {
    mocks.getCurrentUser.mockResolvedValue({
      id: 2,
      role: "OWNER",
      email: "mai@gearloop.local",
      name: "Mai",
    });

    const badRes = await postMarkRead(
      new Request("http://localhost/api/notifications/abc/read", {
        method: "POST",
      }),
      routeContext({ id: "abc" }),
    );
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).code).toBe("ERR-USR-005");

    mocks.findById.mockResolvedValueOnce(null);
    const missingRes = await postMarkRead(
      new Request("http://localhost/api/notifications/99999/read", {
        method: "POST",
      }),
      routeContext({ id: "99999" }),
    );
    expect(missingRes.status).toBe(404);
    expect((await missingRes.json()).code).toBe("ERR-USR-004");
  });

  it("marks all unread notifications as read for the signed-in user", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({
      id: 4,
      role: "RENTER",
      email: "an@gearloop.local",
      name: "An",
    });
    mocks.markAllAsRead.mockResolvedValueOnce(3);

    const res = await postMarkAllRead(
      new Request("http://localhost/api/notifications/read-all", {
        method: "POST",
      }),
      routeContext(),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: { updatedCount: 3, unreadCount: 0 },
    });
    expect(mocks.markAllAsRead).toHaveBeenCalledWith(4, expect.any(Date));
  });
});
