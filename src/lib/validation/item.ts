import { z } from "zod";
import { AppError } from "../../server/errors";
import { dateRangeSchema, type DateRangeInput } from "./date-range";

export const DEPOSIT_MIN_PERCENT = 20;
export const DEPOSIT_MAX_PERCENT = 50;
export const MAX_ITEM_PHOTOS = 10;

const photoUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) =>
      value.startsWith("/") ||
      value.startsWith("https://") ||
      value.startsWith("http://"),
    "URL ảnh không hợp lệ",
  );

export const createItemInputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  categoryId: z.coerce.number().int().positive(),
  replacementValueVnd: z.coerce.number().int(),
  pricePerDayVnd: z.coerce.number().int(),
  depositPercent: z.coerce.number().int(),
  photoUrls: z.array(photoUrlSchema).min(1).max(MAX_ITEM_PHOTOS),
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
  const categoryId = Number(raw.categoryId);
  if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
    missing.push("Danh mục");
  }
  if (!Array.isArray(raw.photoUrls) || raw.photoUrls.length < 1) {
    missing.push("Ảnh thiết bị");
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
  url: z.string().min(1, "URL ảnh không được để trống"),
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
    .max(5000, "Mô tả không được vượt quá 5000 ký tự")
    .nullable()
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
    .min(1, "Tin đăng phải có tối thiểu 1 ảnh")
    .optional(),
});

export const itemIdParamSchema = z.object({
  id: z.coerce.number().int().positive("Mã thiết bị không hợp lệ"),
});

export type RateTierInput = z.infer<typeof rateTierInputSchema>;
export type ItemPhotoInput = z.infer<typeof itemPhotoInputSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
