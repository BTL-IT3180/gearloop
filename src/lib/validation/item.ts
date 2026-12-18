import { z } from "zod";
import { AppError } from "../../server/errors";
import { dateRangeSchema, type DateRangeInput } from "./date-range";

export const DEPOSIT_MIN_PERCENT = 20;
export const DEPOSIT_MAX_PERCENT = 50;
export const MIN_ITEM_PHOTOS = 1;
export const MAX_ITEM_PHOTOS = 10;
export const MAX_ITEM_PHOTO_URL_LENGTH = 2000;
export const CONDITION_UPLOAD_PATH_PREFIX = "/api/uploads/";

/**
 * Q7 (D5): Đường dẫn ảnh tin đăng không được trỏ vào kho tệp bằng chứng bàn giao (/api/uploads/...).
 */
export function isConditionUploadUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) {
    const pathname = trimmed.split(/[?#]/, 1)[0].toLowerCase();
    return (
      pathname === "/api/uploads" ||
      pathname.startsWith(CONDITION_UPLOAD_PATH_PREFIX)
    );
  }
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const pathname = new URL(trimmed).pathname.toLowerCase();
      return (
        pathname === "/api/uploads" ||
        pathname.startsWith(CONDITION_UPLOAD_PATH_PREFIX)
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Q7 (D5): Ảnh tin đăng là URL công khai (đường dẫn tương đối `/...` hoặc `http(s)://...`),
 * không yêu cầu tải tệp lên và không được trỏ vào kho bằng chứng bàn giao `/api/uploads/...`.
 */
export function isValidItemPhotoUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_ITEM_PHOTO_URL_LENGTH) return false;
  if (isConditionUploadUrl(trimmed)) return false;

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }
  return false;
}

export const photoUrlSchema = z
  .string()
  .trim()
  .min(1, "URL ảnh không được để trống")
  .max(MAX_ITEM_PHOTO_URL_LENGTH, "URL ảnh quá dài")
  .refine(isValidItemPhotoUrl, "URL ảnh thiết bị không hợp lệ");

export const createItemInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  condition: z.string().trim().min(1).max(1000),
  categoryId: z.coerce.number().int().positive(),
  replacementValueVnd: z.coerce.number().int(),
  pricePerDayVnd: z.coerce.number().int(),
  depositPercent: z.coerce.number().int(),
  photoUrls: z.array(photoUrlSchema).min(MIN_ITEM_PHOTOS).max(MAX_ITEM_PHOTOS),
  availabilityRanges: z.array(dateRangeSchema).min(1),
});

export type CreateItemInput = z.infer<typeof createItemInputSchema>;

/** Trả về ngày hôm nay theo UTC dạng YYYY-MM-DD để so khớp @db.Date. */
export function getTodayUtcDateString(now: Date = new Date()): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )
    .toISOString()
    .slice(0, 10);
}

function collectMissingRequiredLabels(raw: Record<string, unknown>): string[] {
  const missing: string[] = [];

  if (typeof raw.title !== "string" || !raw.title.trim()) {
    missing.push("Tiêu đề");
  }
  if (typeof raw.description !== "string" || !raw.description.trim()) {
    missing.push("Mô tả");
  }
  if (typeof raw.condition !== "string" || !raw.condition.trim()) {
    missing.push("Tình trạng thiết bị");
  }
  const categoryId = Number(raw.categoryId);
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
    missing.push("Danh mục");
  }
  if (!Array.isArray(raw.photoUrls) || raw.photoUrls.length < MIN_ITEM_PHOTOS) {
    missing.push("Ảnh thiết bị");
  } else if (raw.photoUrls.length > MAX_ITEM_PHOTOS) {
    missing.push("Ảnh thiết bị (tối đa 10 ảnh)");
  } else if (
    raw.photoUrls.some((url) => !photoUrlSchema.safeParse(url).success)
  ) {
    missing.push("Ảnh thiết bị hợp lệ");
  }
  if (
    !Array.isArray(raw.availabilityRanges) ||
    raw.availabilityRanges.length < 1
  ) {
    missing.push("Khung ngày rảnh");
  }

  return missing;
}

function validateNumericFields(raw: Record<string, unknown>): void {
  const missingFinance: string[] = [];
  if (raw.replacementValueVnd === undefined || raw.replacementValueVnd === "") {
    missingFinance.push("Giá trị thay thế");
  }
  if (raw.pricePerDayVnd === undefined || raw.pricePerDayVnd === "") {
    missingFinance.push("Giá thuê/ngày");
  }
  if (raw.depositPercent === undefined || raw.depositPercent === "") {
    missingFinance.push("Mức cọc (%)");
  }
  if (missingFinance.length > 0) {
    throw new AppError("ERR-USR-005", missingFinance, 400);
  }

  const replacementValueVnd = Number(raw.replacementValueVnd);
  const pricePerDayVnd = Number(raw.pricePerDayVnd);
  if (
    !Number.isSafeInteger(pricePerDayVnd) ||
    pricePerDayVnd <= 0 ||
    !Number.isSafeInteger(replacementValueVnd) ||
    replacementValueVnd <= 0
  ) {
    throw new AppError("ERR-USR-006");
  }

  const depositPercent = Number(raw.depositPercent);
  if (
    !Number.isSafeInteger(depositPercent) ||
    depositPercent < DEPOSIT_MIN_PERCENT ||
    depositPercent > DEPOSIT_MAX_PERCENT
  ) {
    throw new AppError("ERR-USR-014");
  }
}

function validateAvailabilityRanges(
  rawRanges: unknown[],
  todayUtc: string,
): void {
  const parsedRanges: DateRangeInput[] = [];

  for (const item of rawRanges) {
    const parsed = dateRangeSchema.safeParse(item);
    if (!parsed.success) {
      throw new AppError("ERR-USR-003");
    }
    if (parsed.data.startDate < todayUtc) {
      throw new AppError("ERR-USR-002");
    }
    parsedRanges.push(parsed.data);
  }

  const sorted = [...parsedRanges].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startDate <= sorted[i - 1].endDate) {
      throw new AppError("ERR-USR-005", ["Khung ngày rảnh không chồng lấn"], 400);
    }
  }
}

/**
 * Kiểm tra dữ liệu tạo tin theo đúng thứ tự mã lỗi US-002 (AC-002-02..07).
 */
export function parseCreateItemInput(
  input: unknown,
  todayUtc: string = getTodayUtcDateString(),
): CreateItemInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-005", ["Thông tin tin đăng"], 400);
  }

  const raw = input as Record<string, unknown>;
  const missing = collectMissingRequiredLabels(raw);
  if (missing.length > 0) {
    throw new AppError("ERR-USR-005", missing, 400);
  }

  validateNumericFields(raw);
  validateAvailabilityRanges(raw.availabilityRanges as unknown[], todayUtc);

  const parsed = createItemInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Thông tin tin đăng"], 400);
  }

  return parsed.data;
}

/**
 * Bung danh sách khoảng ngày đóng [startDate, endDate] thành các Date UTC 00:00:00Z.
 */
export function expandAvailabilityRanges(
  ranges: readonly DateRangeInput[],
): Date[] {
  const uniqueDates = new Set<string>();

  for (const range of ranges) {
    const cursor = new Date(`${range.startDate}T00:00:00.000Z`);
    const end = new Date(`${range.endDate}T00:00:00.000Z`);
    while (cursor <= end) {
      uniqueDates.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  return [...uniqueDates]
    .sort()
    .map((dateStr) => new Date(`${dateStr}T00:00:00.000Z`));
}

// US-003 (E1-F3): Schema cập nhật / lưu trữ tin đã đăng
export const rateTierInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    minDays: z.number().int().min(1, "Số ngày tối thiểu phải từ 1 trở lên"),
    maxDays: z
      .number()
      .int()
      .min(1, "Số ngày tối đa phải từ 1 trở lên")
      .nullable()
      .optional(),
    pricePerDayVnd: z.number().int().min(0, "Giá thuê mỗi ngày không được âm"),
  })
  .refine((tier) => tier.maxDays == null || tier.maxDays >= tier.minDays, {
    message: "Số ngày tối đa phải lớn hơn hoặc bằng số ngày tối thiểu",
    path: ["maxDays"],
  });

export const itemPhotoInputSchema = z.object({
  id: z.number().int().positive().optional(),
  url: photoUrlSchema,
  isBaseline: z.boolean().optional(),
});

export const updateItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Tiêu đề phải có tối thiểu 3 ký tự")
    .max(200, "Tiêu đề không được vượt quá 200 ký tự")
    .optional(),
  description: z
    .string()
    .trim()
    .min(1, "Mô tả không được để trống")
    .max(4000, "Mô tả không được vượt quá 4000 ký tự")
    .optional(),
  condition: z
    .string()
    .trim()
    .min(1, "Tình trạng thiết bị không được để trống")
    .max(1000, "Tình trạng thiết bị không được vượt quá 1000 ký tự")
    .optional(),
  replacementValueVnd: z
    .number()
    .int()
    .positive("Giá trị thay thế phải là số nguyên dương")
    .optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  rateTiers: z.array(rateTierInputSchema).optional(),
  photos: z
    .array(itemPhotoInputSchema)
    .min(MIN_ITEM_PHOTOS, "Tin đăng phải có tối thiểu 1 ảnh")
    .max(MAX_ITEM_PHOTOS, "Tin đăng chỉ được tối đa 10 ảnh")
    .optional(),
});

/**
 * Kiểm tra dữ liệu cập nhật tin đăng (US-003 / E4-F4-T2 #288):
 * - Nếu gửi `description` hoặc `condition` thì không được rỗng/chỉ khoảng trắng/null (ERR-USR-005).
 * - Nếu gửi `photos` thì phải từ 1–10 URL hợp lệ theo cùng quy tắc Q7 (không trỏ vào `/api/uploads/...`).
 */
export function parseUpdateItemInput(input: unknown): UpdateItemInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("ERR-USR-005", ["Dữ liệu cập nhật"], 400);
  }

  const raw = input as Record<string, unknown>;
  const missing: string[] = [];

  if ("description" in raw && raw.description !== undefined) {
    if (typeof raw.description !== "string" || !raw.description.trim()) {
      missing.push("Mô tả");
    }
  }
  if ("condition" in raw && raw.condition !== undefined) {
    if (typeof raw.condition !== "string" || !raw.condition.trim()) {
      missing.push("Tình trạng thiết bị");
    }
  }
  if ("photos" in raw && raw.photos !== undefined) {
    if (!Array.isArray(raw.photos) || raw.photos.length < MIN_ITEM_PHOTOS) {
      missing.push("Ảnh thiết bị");
    } else if (raw.photos.length > MAX_ITEM_PHOTOS) {
      missing.push("Ảnh thiết bị (tối đa 10 ảnh)");
    } else if (
      raw.photos.some((photo) => !itemPhotoInputSchema.safeParse(photo).success)
    ) {
      missing.push("Ảnh thiết bị hợp lệ");
    }
  }

  if (missing.length > 0) {
    throw new AppError("ERR-USR-005", missing, 400);
  }

  const parsed = updateItemSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Dữ liệu cập nhật"], 400);
  }

  return parsed.data;
}

export const itemIdParamSchema = z.object({
  id: z.coerce.number().int().positive("Mã thiết bị không hợp lệ"),
});

export type RateTierInput = z.infer<typeof rateTierInputSchema>;
export type ItemPhotoInput = z.infer<typeof itemPhotoInputSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
