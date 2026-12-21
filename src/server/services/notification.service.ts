import { Prisma, type PrismaClient } from "@prisma/client";
import {
  formatNotification,
  isActiveNotificationCode,
  type NotificationCode,
  type NotificationView,
} from "../../lib/notifications";
import { requireOwnership, requireRole } from "../../lib/rbac";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import {
  notificationRepository,
  type CreateNotificationRecordInput,
} from "../repositories/notification.repository";
import { requireActorRole, toRbacSession, type ServiceActor } from "../utils/actor";

type DbClient = PrismaClient | Prisma.TransactionClient;

export type NotificationActor = ServiceActor;

export type ListNotificationsQuery = {
  limit?: number;
  unreadOnly?: boolean;
};

export type NotificationListResult = {
  items: NotificationView[];
  unreadCount: number;
};

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function normalizeLimit(rawLimit: number | undefined): number {
  if (rawLimit === undefined || !Number.isFinite(rawLimit)) {
    return DEFAULT_LIMIT;
  }
  const intLimit = Math.trunc(rawLimit);
  if (intLimit < 1) return 1;
  if (intLimit > MAX_LIMIT) return MAX_LIMIT;
  return intLimit;
}

function parseNotificationId(rawId: unknown): number {
  const value =
    typeof rawId === "number"
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId.trim())
        : NaN;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new AppError("ERR-USR-005", ["Mã thông báo"], 400);
  }
  return value;
}

function assertValidCode(code: string): asserts code is NotificationCode {
  if (!isActiveNotificationCode(code)) {
    throw new Error(`Invalid or inactive notification code: ${code}`);
  }
}

/**
 * Helper dùng chung cho các service Booking / Claim / Admin gọi bên trong `prisma.$transaction(tx)`.
 * Bảo đảm thông báo chỉ tồn tại khi transaction nghiệp vụ commit thành công.
 */
export async function emitNotification(
  tx: DbClient,
  input: CreateNotificationRecordInput,
): Promise<NotificationView> {
  assertValidCode(input.code);
  const created = await notificationRepository.create(tx, input);
  return formatNotification(created);
}

/**
 * Phát nhiều thông báo trong cùng transaction (dùng cho sự kiện 2 bên như NTF-009, NTF-010, NTF-011).
 */
export async function emitNotifications(
  tx: DbClient,
  inputs: readonly CreateNotificationRecordInput[],
): Promise<number> {
  for (const input of inputs) {
    assertValidCode(input.code);
  }
  return notificationRepository.createMany(tx, inputs);
}

/**
 * Lấy danh sách thông báo của chính user đang đăng nhập (chỉ đọc, không phát lại thông báo).
 */
export async function listUserNotifications(
  actor: NotificationActor | null | undefined,
  query: ListNotificationsQuery = {},
): Promise<NotificationListResult> {
  const session = toRbacSession(actor);
  requireRole(session, "ADMIN", "OWNER", "RENTER");
  const user = actor as NotificationActor;
  const limit = normalizeLimit(query.limit);

  const [records, unreadCount] = await Promise.all([
    notificationRepository.listByUser(user.id, {
      limit,
      unreadOnly: Boolean(query.unreadOnly),
    }),
    notificationRepository.countUnreadByUser(user.id),
  ]);

  return {
    items: records.map(formatNotification),
    unreadCount,
  };
}

/** Phân trang hộp thư nội bộ; cả hai bộ đếm luôn tính trên toàn bộ hộp thư. */
export async function listNotificationPage(
  actor: NotificationActor | null | undefined,
  page: number,
  unreadOnly: boolean,
) {
  const user = requireActorRole(actor, "ADMIN", "OWNER", "RENTER");
  const requestedPage = Number.isSafeInteger(page) && page > 0 ? page : 1;

  // Giữ số trang và danh sách nhất quán khi có thông báo mới hoặc vừa được đọc.
  return prisma.$transaction(
    async (tx) => {
      const { total, unreadCount } = await notificationRepository.countByUser(user.id, tx);
      const count = unreadOnly ? unreadCount : total;
      const pageCount = Math.max(1, Math.ceil(count / MAX_LIMIT));
      const currentPage = Math.min(requestedPage, pageCount);
      const records = count === 0
        ? []
        : await notificationRepository.listByUser(
            user.id,
            { limit: MAX_LIMIT, skip: (currentPage - 1) * MAX_LIMIT, unreadOnly },
            tx,
          );

      return {
        items: records.map(formatNotification),
        unreadCount,
        total,
        page: currentPage,
        pageCount,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

/**
 * Đánh dấu đã đọc một thông báo thuộc quyền sở hữu của user hiện tại (idempotent).
 */
export async function markNotificationRead(
  actor: NotificationActor | null | undefined,
  rawId: unknown,
): Promise<{ notification: NotificationView; unreadCount: number }> {
  const session = toRbacSession(actor);
  requireRole(session, "ADMIN", "OWNER", "RENTER");
  const user = actor as NotificationActor;
  const id = parseNotificationId(rawId);

  const existing = await notificationRepository.findById(id);
  if (!existing) {
    throw new AppError("ERR-USR-004");
  }

  requireOwnership({ ownerId: existing.userId }, session);

  const updated =
    existing.readAt !== null
      ? existing
      : await notificationRepository.markAsRead(id, new Date(), user.id);

  if (!updated) {
    throw new AppError("ERR-USR-004");
  }

  const unreadCount = await notificationRepository.countUnreadByUser(user.id);
  return {
    notification: formatNotification(updated),
    unreadCount,
  };
}

/**
 * Đánh dấu đã đọc toàn bộ thông báo chưa đọc của user hiện tại.
 */
export async function markAllNotificationsRead(
  actor: NotificationActor | null | undefined,
): Promise<{ updatedCount: number; unreadCount: number }> {
  const session = toRbacSession(actor);
  requireRole(session, "ADMIN", "OWNER", "RENTER");
  const user = actor as NotificationActor;

  const updatedCount = await notificationRepository.markAllAsRead(
    user.id,
    new Date(),
  );
  return { updatedCount, unreadCount: 0 };
}
