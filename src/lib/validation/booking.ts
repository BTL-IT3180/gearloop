import { z } from "zod";
import { AppError } from "../../server/errors";
import {
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_REASON_MIN_LENGTH,
} from "./admin-user";
import { calendarDateSchema } from "./date-range";
import { getTodayUtcDateString } from "./item";

export const DAY_MS = 24 * 60 * 60 * 1000;

export const createBookingInputSchema = z.object({
  itemId: z.coerce.number().int().positive(),
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
  voucherId: z.number().int().positive().nullable().optional(),
  pickupPointId: z.coerce.number().int().positive().optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingInputSchema>;

export type PricingRateTier = {
  minDays: number;
  maxDays: number | null;
  pricePerDayVnd: number;
};

export type BookingPricingSummary = {
  days: number;
  pricePerDayVnd: number;
  totalVnd: number;
  depositPercent: number;
  depositVnd: number;
};

/**
 * Chuyển chuỗi ngày YYYY-MM-DD sang Date UTC 00:00:00Z.
 */
export function toUtcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/**
 * Đếm số ngày thuê bao gồm cả hai đầu [startDate, endDate].
 */
export function countInclusiveDays(startDate: string, endDate: string): number {
  const startMs = toUtcDate(startDate).getTime();
  const endMs = toUtcDate(endDate).getTime();
  return Math.floor((endMs - startMs) / DAY_MS) + 1;
}

/**
 * Kiểm tra và chuẩn hóa dữ liệu đặt thuê theo AC-005-03, AC-005-04 và Q11.
 * Chỉ giữ itemId, startDate, endDate — bỏ qua mọi field giá/cọc/trạng thái do client gửi.
 */
export function parseCreateBookingInput(
  input: unknown,
  todayUtc: string = getTodayUtcDateString(),
): CreateBookingInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-005", ["Thông tin đặt thuê"], 400);
  }

  const raw = input as Record<string, unknown>;
  const missing: string[] = [];

  if (
    raw.itemId === undefined ||
    raw.itemId === null ||
    String(raw.itemId).trim() === ""
  ) {
    missing.push("Thiết bị");
  }
  if (typeof raw.startDate !== "string" || !raw.startDate.trim()) {
    missing.push("Ngày bắt đầu");
  }
  if (typeof raw.endDate !== "string" || !raw.endDate.trim()) {
    missing.push("Ngày kết thúc");
  }

  if (missing.length > 0) {
    throw new AppError("ERR-USR-005", missing, 400);
  }

  const itemId = Number(raw.itemId);
  if (!Number.isSafeInteger(itemId) || itemId < 1) {
    throw new AppError("ERR-USR-005", ["Thiết bị"], 400);
  }

  const startParsed = calendarDateSchema.safeParse(raw.startDate);
  const endParsed = calendarDateSchema.safeParse(raw.endDate);
  if (!startParsed.success || !endParsed.success) {
    throw new AppError("ERR-USR-003");
  }

  if (startParsed.data < todayUtc) {
    throw new AppError("ERR-USR-002");
  }

  if (endParsed.data < startParsed.data) {
    throw new AppError("ERR-USR-003");
  }

  let voucherId: number | null = null;
  if (raw.voucherId !== undefined && raw.voucherId !== null) {
    if (
      typeof raw.voucherId === "number" &&
      Number.isSafeInteger(raw.voucherId) &&
      raw.voucherId >= 1
    ) {
      voucherId = raw.voucherId;
    } else if (
      typeof raw.voucherId === "string" &&
      /^\d+$/.test(raw.voucherId.trim())
    ) {
      const parsedVoucherId = Number(raw.voucherId.trim());
      if (!Number.isSafeInteger(parsedVoucherId) || parsedVoucherId < 1) {
        throw new AppError("ERR-USR-005", ["Phiếu giảm giá"], 400);
      }
      voucherId = parsedVoucherId;
    } else {
      throw new AppError("ERR-USR-005", ["Phiếu giảm giá"], 400);
    }
  }

  let pickupPointId: number | undefined;
  if (
    raw.pickupPointId !== undefined &&
    raw.pickupPointId !== null &&
    String(raw.pickupPointId).trim() !== ""
  ) {
    const parsedPointId = Number(raw.pickupPointId);
    if (!Number.isSafeInteger(parsedPointId) || parsedPointId < 1) {
      throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
    }
    pickupPointId = parsedPointId;
  }

  return {
    itemId,
    startDate: startParsed.data,
    endDate: endParsed.data,
    ...(voucherId !== null ? { voucherId } : {}),
    ...(pickupPointId !== undefined ? { pickupPointId } : {}),
  };
}

/**
 * Tính snapshot tiền thuê theo bậc giá phù hợp và tiền cọc theo % giá trị thay thế.
 */
export function resolveBookingPricing(params: {
  days: number;
  rateTiers: readonly PricingRateTier[];
  replacementValueVnd: number;
  depositPolicyPercent: number | null;
  depositCapPercent: number;
}): BookingPricingSummary | null {
  const {
    days,
    rateTiers,
    replacementValueVnd,
    depositPolicyPercent,
    depositCapPercent,
  } = params;

  if (!Number.isSafeInteger(days) || days < 1) {
    return null;
  }

  const matchingTier = rateTiers.find(
    (tier) =>
      days >= tier.minDays && (tier.maxDays === null || days <= tier.maxDays),
  );
  if (!matchingTier) {
    return null;
  }

  const totalVnd = matchingTier.pricePerDayVnd * days;
  const effectiveDepositPercent =
    depositPolicyPercent === null
      ? 0
      : Math.min(Math.max(depositPolicyPercent, 0), depositCapPercent);
  const depositVnd = Math.round(
    (replacementValueVnd * effectiveDepositPercent) / 100,
  );

  return {
    days,
    pricePerDayVnd: matchingTier.pricePerDayVnd,
    totalVnd,
    depositPercent: effectiveDepositPercent,
    depositVnd,
  };
}

/**
 * Kiểm tra bookingId từ route params; trả 404 ERR-USR-004 nếu không hợp lệ.
 */
export function parseBookingId(rawId: unknown): number {
  const id =
    typeof rawId === "number"
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId.trim())
        : NaN;
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppError("ERR-USR-004");
  }
  return id;
}

const optionalReasonSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

/**
 * Đọc lý do tùy chọn khi từ chối hoặc hủy đơn (tối đa 500 ký tự).
 */
export function parseOptionalBookingReason(input: unknown): string | null {
  if (input === undefined || input === null) {
    return null;
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-005", ["Lý do"], 400);
  }
  const parsed = optionalReasonSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Lý do"], 400);
  }
  const reason = parsed.data.reason?.trim();
  return reason && reason.length > 0 ? reason : null;
}

export const ADMIN_CANCEL_SAFETY_CATEGORIES = [
  "DANGEROUS_ITEM",
  "ACCOUNT_SUSPENSION",
  "VERIFIED_FRAUD",
  "LEGAL_REQUEST",
] as const;

export type AdminCancelSafetyCategory =
  (typeof ADMIN_CANCEL_SAFETY_CATEGORIES)[number];

export const ADMIN_CANCEL_FAULT_PARTIES = ["NONE", "OWNER", "RENTER"] as const;

export type AdminCancelFaultParty =
  (typeof ADMIN_CANCEL_FAULT_PARTIES)[number];

export type AdminEmergencyCancelInput = {
  reason: string;
  safetyCategory: AdminCancelSafetyCategory;
  faultParty: AdminCancelFaultParty;
};

const adminEmergencyReasonSchema = z
  .string()
  .trim()
  .min(ADMIN_REASON_MIN_LENGTH)
  .max(ADMIN_REASON_MAX_LENGTH);

const adminCancelSafetyCategorySchema = z.enum(ADMIN_CANCEL_SAFETY_CATEGORIES);
const adminCancelFaultPartySchema = z.enum(ADMIN_CANCEL_FAULT_PARTIES);

/**
 * Kiểm tra đầu vào Admin hủy khẩn cấp đơn thuê (Q-A1 / #295):
 * - Lý do bắt buộc 10–500 ký tự sau trim, thiếu/sai -> ERR-USR-023 (400).
 * - safetyCategory mặc định DANGEROUS_ITEM, faultParty mặc định NONE.
 */
export function parseAdminEmergencyCancelInput(
  input: unknown,
): AdminEmergencyCancelInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-023");
  }

  const raw = input as Record<string, unknown>;
  const reasonParsed = adminEmergencyReasonSchema.safeParse(raw.reason);
  if (!reasonParsed.success) {
    throw new AppError("ERR-USR-023");
  }

  let safetyCategory: AdminCancelSafetyCategory = "DANGEROUS_ITEM";
  if (raw.safetyCategory !== undefined) {
    const categoryParsed = adminCancelSafetyCategorySchema.safeParse(
      raw.safetyCategory,
    );
    if (!categoryParsed.success) {
      throw new AppError("ERR-USR-005", ["Nhóm lý do an toàn"], 400);
    }
    safetyCategory = categoryParsed.data;
  }

  let faultParty: AdminCancelFaultParty = "NONE";
  if (raw.faultParty !== undefined) {
    const faultParsed = adminCancelFaultPartySchema.safeParse(raw.faultParty);
    if (!faultParsed.success) {
      throw new AppError("ERR-USR-005", ["Bên chịu trách nhiệm"], 400);
    }
    faultParty = faultParsed.data;
  }

  return {
    reason: reasonParsed.data,
    safetyCategory,
    faultParty,
  };
}
