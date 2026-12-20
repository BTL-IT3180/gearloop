import { Prisma, type PrismaClient } from "@prisma/client";
import type { Session } from "next-auth";
import { resolveDepositCapPercent } from "../../features/deposits/rules";
import {
  expandAvailabilityRanges,
  parseCreateItemInput,
  parseUpdateItemInput,
  type UpdateItemInput,
} from "../../lib/validation/item";
import { requireOwnership, requireRole } from "../../lib/rbac";
import { prisma } from "../db/client";
import { AppError, unauthorized } from "../errors";
import { itemRepository, type ItemWithDetails } from "../repositories/item.repository";
import { toRbacSession, type ServiceActor } from "../utils/actor";
import { runTransactionWithRetry } from "../utils/transaction";
import {
  assertItemCanBeArchivedByOwner,
  assertOwnerCanModifyItemStatus,
} from "./moderation-policy.service";
import { matchSavedSearchAlertsForItem } from "./saved-search-alert.service";

export type { ServiceActor };

type RbacSession = Pick<Session, "user"> | null | undefined;

/**
 * Tạo tin cho thuê mới cho Owner trong một transaction (Item + Photo + RateTier + DepositPolicy + CalendarDay).
 */
export async function createOwnerItem(
  actor: ServiceActor | null | undefined,
  rawInput: unknown,
  options?: { db?: PrismaClient },
) {
  requireRole(toRbacSession(actor), "OWNER");
  const owner = actor as ServiceActor;
  const db = options?.db ?? prisma;

  const ownerRecord = await itemRepository.findUserStatusById(owner.id, db);
  if (!ownerRecord) throw new AppError("ERR-SYS-003");
  if (!ownerRecord.isActive) throw new AppError("ERR-USR-011");

  const input = parseCreateItemInput(rawInput);
  const calendarDates = expandAvailabilityRanges(input.availabilityRanges);

  return db.$transaction(async (tx) => {
    const category = await itemRepository.findCategoryById(input.categoryId, tx);
    if (!category) {
      throw new AppError("ERR-USR-005", ["Danh mục hợp lệ"], 400);
    }

    const capSetting = await itemRepository.findPolicyValue(
      "deposit_cap_percent",
      tx,
    );
    const depositCap = resolveDepositCapPercent(capSetting?.value);

    if (input.depositPercent > depositCap) {
      throw new AppError("ERR-USR-014");
    }

    let pickupPointIds: number[];
    if (input.pickupPointIds !== undefined) {
      const foundPoints = await itemRepository.findActivePickupPointsByIds(
        input.pickupPointIds,
        tx,
      );
      if (foundPoints.length !== input.pickupPointIds.length) {
        throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
      }
      pickupPointIds = input.pickupPointIds;
    } else {
      const activePoints = await itemRepository.listActivePickupPoints(tx);
      pickupPointIds = activePoints[0] ? [activePoints[0].id] : [];
    }

    const created = await itemRepository.createItemWithDetails(tx, {
      ownerId: owner.id,
      categoryId: input.categoryId,
      title: input.title,
      description: input.description,
      condition: input.condition,
      replacementValueVnd: input.replacementValueVnd,
      pricePerDayVnd: input.pricePerDayVnd,
      depositPercent: input.depositPercent,
      photoUrls: input.photoUrls,
      calendarDates,
      pickupPointIds,
    });

    if (created.status === "ACTIVE") {
      await matchSavedSearchAlertsForItem(created.id, { tx });
    }

    return created;
  });
}

/**
 * Lấy danh sách tin cho thuê của chính Owner đang đăng nhập.
 */
export async function listOwnerItems(actor: ServiceActor | null | undefined) {
  requireRole(toRbacSession(actor), "OWNER");
  const owner = actor as ServiceActor;
  return itemRepository.listItemsByOwner(owner.id);
}

/**
 * Lấy danh sách danh mục thiết bị cho form đăng tin.
 */
export async function listItemCategories() {
  return itemRepository.listCategories();
}

export async function listActivePickupPoints() {
  return itemRepository.listActivePickupPoints();
}

export class ItemService {
  /**
   * AC-003-01: Lấy danh sách tin đăng thuộc quyền sở hữu của Owner
   */
  async getMyItems(session: RbacSession): Promise<ItemWithDetails[]> {
    requireRole(session, "OWNER");
    const userId = Number(session?.user?.id);
    if (!Number.isSafeInteger(userId) || userId < 1) throw unauthorized();

    return itemRepository.findByOwnerId(userId);
  }

  /**
   * Lấy chi tiết tin đăng theo ID (dùng cho Owner/Admin xem cả tin ARCHIVED/SUSPENDED)
   */
  async getItemById(id: number, session?: RbacSession): Promise<ItemWithDetails> {
    const item = await itemRepository.findById(id);
    if (!item) {
      throw new AppError("ERR-USR-004");
    }

    const currentUserId = session?.user?.id ? Number(session.user.id) : null;
    const isOwner = currentUserId !== null && item.ownerId === currentUserId;
    const isAdmin = session?.user?.role === "ADMIN";

    // Nếu tin đang bị ẩn (ARCHIVED) hoặc bị khóa (SUSPENDED), chỉ chủ sở hữu hoặc Admin mới được xem
    if (item.status !== "ACTIVE" && !isOwner && !isAdmin) {
      throw new AppError("ERR-USR-004");
    }

    return item;
  }

  /**
   * AC-003-02..08 & E4-F2-T4 (Q9 Bảng c):
   * Cập nhật thông tin, trạng thái, giá thuê và ảnh của tin đăng trong cùng transaction
   * có khóa dòng Item (Rank 2) -> Booking (Rank 3) để đồng bộ với luồng kiểm duyệt Admin và đặt thuê.
   */
  async updateItem(
    id: number,
    input: UpdateItemInput,
    session: RbacSession,
    options?: { db?: PrismaClient },
  ): Promise<ItemWithDetails> {
    // 1. Phân quyền: Phải là OWNER
    requireRole(session, "OWNER");
    const actorId = Number(session?.user?.id);
    if (!Number.isSafeInteger(actorId) || actorId < 1) throw unauthorized();
    const validatedInput = parseUpdateItemInput(input);
    const db = options?.db ?? prisma;

    return runTransactionWithRetry(
      db,
      async (tx) => {
        // 2a. Khóa User người thao tác (Rank 1) và đọc lại isActive trong giao dịch: Admin khóa tài khoản
        // (giữ User FOR NO KEY UPDATE) và Owner sửa/lưu trữ tin không thể cùng commit trên dữ liệu cũ.
        const actor = await itemRepository.lockActorById(actorId, tx);
        if (!actor) throw unauthorized();
        if (!actor.isActive) throw new AppError("ERR-USR-011");

        // 2b. Khóa dòng Item (Rank 2) trước khi đọc/kiểm tra trạng thái để tránh race với Admin suspend/restore & booking
        await itemRepository.lockItemById(id, tx);

        const item = await itemRepository.findById(id, tx);
        if (!item) {
          throw new AppError("ERR-USR-004");
        }

        // 3. Phân quyền dữ liệu: Chỉ chủ sở hữu mới được sửa tin của mình (BR-003-01, AC-003-07)
        requireOwnership(item, session);

        // 4. Q9 (Bảng c C8 / AC-003-08): Tin bị Admin đình chỉ (SUSPENDED), Owner không được sửa/mở lại/lưu trữ -> 403 ERR-USR-008
        assertOwnerCanModifyItemStatus(item.status);

        // 5. Q9 (Bảng c C1–C7, BR-003-04): Lưu trữ tin (ACTIVE -> ARCHIVED) bị chặn ERR-USR-020 nếu còn booking đang chạy (gồm DEPOSIT_HELD)
        if (validatedInput.status === "ARCHIVED" && item.status !== "ARCHIVED") {
          const bookings = await itemRepository.listBookingsForItem(id, tx);
          assertItemCanBeArchivedByOwner(bookings);
        }

        // 5b. Q1 (#291): Kiểm tra mức cọc không vượt trần deposit_cap_percent trong PolicySetting
        if (validatedInput.depositPercent !== undefined) {
          const capSetting = await itemRepository.findPolicyValue("deposit_cap_percent", tx);
          const depositCap = resolveDepositCapPercent(capSetting?.value);
          if (validatedInput.depositPercent > depositCap) {
            throw new AppError("ERR-USR-014");
          }
        }

        const availabilityDates = validatedInput.availabilityRanges?.length
          ? expandAvailabilityRanges(validatedInput.availabilityRanges)
          : undefined;
        const blockedDates = validatedInput.blockedRanges?.length
          ? expandAvailabilityRanges(validatedInput.blockedRanges)
          : undefined;

        if (validatedInput.pickupPointIds !== undefined) {
          const foundPoints = await itemRepository.findActivePickupPointsByIds(
            validatedInput.pickupPointIds,
            tx,
          );
          if (foundPoints.length !== validatedInput.pickupPointIds.length) {
            throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
          }
        }

        // 6. Thực hiện cập nhật trong cùng transaction (ADR-006), bảo toàn snapshot tiền của các booking cũ
        const updated = await itemRepository.update(
          id,
          {
            title: validatedInput.title,
            description: validatedInput.description,
            condition: validatedInput.condition,
            replacementValueVnd: validatedInput.replacementValueVnd,
            depositPercent: validatedInput.depositPercent,
            status: validatedInput.status,
            rateTiers: validatedInput.rateTiers,
            photos: validatedInput.photos,
            availabilityDates,
            blockedDates,
            pickupPointIds: validatedInput.pickupPointIds,
          },
          tx,
        );

        if (updated.status === "ACTIVE") {
          await matchSavedSearchAlertsForItem(updated.id, { tx });
        }

        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

export const itemService = new ItemService();
