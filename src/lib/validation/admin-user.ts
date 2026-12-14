import { z } from "zod";
import { AppError } from "../../server/errors";

export const ADMIN_REASON_MIN_LENGTH = 10;
export const ADMIN_REASON_MAX_LENGTH = 500;

export const positiveInt32IdSchema = z.union([
  z.number().int().min(1).max(2_147_483_647),
  z
    .string()
    .trim()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(2_147_483_647)),
]);

export const adminUserIdSchema = positiveInt32IdSchema;

export const adminModerationReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(ADMIN_REASON_MIN_LENGTH)
    .max(ADMIN_REASON_MAX_LENGTH),
});

/**
 * Kiểm tra và chuẩn hóa ID người dùng cần quản trị.
 */
export function parseAdminUserId(rawId: unknown): number {
  const parsed = adminUserIdSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Mã người dùng"], 400);
  }
  return parsed.data;
}

/**
 * Kiểm tra lý do quản trị bắt buộc (Q10: tối thiểu 10 ký tự sau trim, tối đa 500 ký tự).
 */
export function parseAdminModerationReason(rawInput: unknown): string {
  const parsed = adminModerationReasonSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("ERR-USR-023");
  }
  return parsed.data.reason;
}

/**
 * Trả về thông báo lỗi thân thiện cho form nhập lý do quản trị ở UI.
 */
export function validateModerationReasonClient(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Vui lòng nhập lý do xử lý (tối thiểu 10 ký tự).";
  }
  if (trimmed.length < ADMIN_REASON_MIN_LENGTH) {
    return `Lý do xử lý phải có ít nhất ${ADMIN_REASON_MIN_LENGTH} ký tự.`;
  }
  if (trimmed.length > ADMIN_REASON_MAX_LENGTH) {
    return `Lý do xử lý không được vượt quá ${ADMIN_REASON_MAX_LENGTH} ký tự.`;
  }
  return null;
}
