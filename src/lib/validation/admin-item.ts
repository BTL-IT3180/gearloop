import { AppError } from "../../server/errors";
import {
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_REASON_MIN_LENGTH,
  parseAdminModerationReason,
  positiveInt32IdSchema,
  validateModerationReasonClient,
} from "./admin-user";

export {
  ADMIN_REASON_MAX_LENGTH,
  ADMIN_REASON_MIN_LENGTH,
  parseAdminModerationReason,
  validateModerationReasonClient,
};

/**
 * Kiểm tra và chuẩn hóa ID tin đăng cần quản trị.
 */
export function parseAdminItemId(rawId: unknown): number {
  const parsed = positiveInt32IdSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Mã tin đăng"], 400);
  }
  return parsed.data;
}
