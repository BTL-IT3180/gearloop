import type { Role } from "@prisma/client";
import {
  DEPOSIT_MAX_PERCENT,
  expandAvailabilityRanges,
  parseCreateItemInput,
} from "../../lib/validation/item";
import { prisma } from "../db/client";
import { AppError } from "../errors";
import { requireRole } from "../middleware/requireRole";
import { itemRepository } from "../repositories/item.repository";

export type ServiceActor = {
  id: number;
  role: Role;
};

function toRbacSession(actor: ServiceActor | null | undefined) {
  return actor ? { user: { id: String(actor.id), role: actor.role } } : null;
}

/**
 * Tạo tin cho thuê mới cho Owner trong một transaction (Item + Photo + RateTier + DepositPolicy + CalendarDay).
 */
export async function createOwnerItem(
  actor: ServiceActor | null | undefined,
  rawInput: unknown,
) {
  requireRole(toRbacSession(actor), "OWNER");
  const owner = actor as ServiceActor;

  const ownerRecord = await itemRepository.findUserStatusById(owner.id);
  if (!ownerRecord) throw new AppError("ERR-SYS-003");
  if (!ownerRecord.isActive) throw new AppError("ERR-USR-011");

  const input = parseCreateItemInput(rawInput);
  const calendarDates = expandAvailabilityRanges(input.availabilityRanges);

  return prisma.$transaction(async (tx) => {
    const category = await itemRepository.findCategoryById(input.categoryId, tx);
    if (!category) {
      throw new AppError("ERR-USR-005", ["Danh mục hợp lệ"], 400);
    }

    const capSetting = await itemRepository.findPolicyValue(
      "deposit_cap_percent",
      tx,
    );
    const parsedCap = capSetting ? Number(capSetting.value) : DEPOSIT_MAX_PERCENT;
    const depositCap =
      Number.isSafeInteger(parsedCap) && parsedCap > 0
        ? parsedCap
        : DEPOSIT_MAX_PERCENT;

    if (input.depositPercent > depositCap) {
      throw new AppError("ERR-USR-014");
    }

    return itemRepository.createItemWithDetails(tx, {
      ownerId: owner.id,
      categoryId: input.categoryId,
      title: input.title,
      description: input.description,
      replacementValueVnd: input.replacementValueVnd,
      pricePerDayVnd: input.pricePerDayVnd,
      depositPercent: input.depositPercent,
      photoUrls: input.photoUrls,
      calendarDates,
    });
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
