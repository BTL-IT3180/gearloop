import { z } from "zod";
import { AppError } from "../../server/errors";

export const REVIEW_MIN_RATING = 1;
export const REVIEW_MAX_RATING = 5;
export const REVIEW_COMMENT_MAX_LENGTH = 500;

const reviewCommentSchema = z
  .string()
  .transform((value) => value.trim())
  .refine((value) => value.length <= REVIEW_COMMENT_MAX_LENGTH)
  .transform((value) => (value.length > 0 ? value : null));

/**
 * Schema nghiêm ngặt cho POST /api/bookings/:id/reviews (US-015 / #312):
 * - Chỉ nhận rating (số nguyên 1..5) và comment tùy chọn (≤ 500 ký tự sau trim).
 * - Từ chối mọi trường lạ (.strict()), đặc biệt là authorId/targetId/revieweeId/bookingId.
 */
export const createReviewSchema = z
  .object({
    rating: z
      .number()
      .int()
      .min(REVIEW_MIN_RATING)
      .max(REVIEW_MAX_RATING),
    comment: reviewCommentSchema
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  })
  .strict();

export type CreateReviewInput = {
  rating: number;
  comment: string | null;
};

/**
 * Kiểm tra payload gửi đánh giá hai chiều; trả 400 ERR-USR-005 kèm nhãn trường cụ thể.
 */
export function parseCreateReviewInput(input: unknown): CreateReviewInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-005", ["Thông tin đánh giá"], 400);
  }

  const parsed = createReviewSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    if (field === "rating") {
      throw new AppError("ERR-USR-005", ["Số sao đánh giá"], 400);
    }
    if (field === "comment") {
      throw new AppError("ERR-USR-005", ["Nhận xét"], 400);
    }
    throw new AppError("ERR-USR-005", ["Thông tin đánh giá"], 400);
  }

  return parsed.data;
}

/**
 * Kiểm tra targetUserId từ route params; trả 404 ERR-USR-004 nếu không phải số nguyên dương.
 */
export function parseTargetUserId(rawId: unknown): number {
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
