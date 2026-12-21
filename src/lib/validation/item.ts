import { z } from "zod";
import { AppError } from "../../server/errors";
import { calendarDateSchema, dateRangeSchema, type DateRangeInput } from "./date-range";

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

export function normalizePickupPointIds(rawIds: unknown): number[] {
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
  }
  const seen = new Set<number>();
  const normalized: number[] = [];
  for (const item of rawIds) {
    const id =
      typeof item === "number"
        ? item
        : typeof item === "string" && /^\d+$/.test(item.trim())
          ? Number(item.trim())
          : NaN;
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new AppError("ERR-USR-005", ["Điểm nhận đồ"], 400);
    }
    if (!seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  return normalized;
}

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
  pickupPointIds: z.array(z.coerce.number().int().positive()).min(1).optional(),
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

function validateDateRanges(
  rawRanges: unknown[],
  todayUtc: string,
  overlapLabel: string,
): DateRangeInput[] {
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
      throw new AppError("ERR-USR-005", [overlapLabel], 400);
    }
  }
  return sorted;
}

function validateAvailabilityRanges(
  rawRanges: unknown[],
  todayUtc: string,
): void {
  validateDateRanges(rawRanges, todayUtc, "Khung ngày rảnh không chồng lấn");
}

function validateRateTiersNoOverlap(
  tiers: readonly { minDays: number; maxDays?: number | null }[],
): void {
  const sorted = [...tiers].sort((a, b) => a.minDays - b.minDays);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.maxDays == null || curr.minDays <= prev.maxDays) {
      throw new AppError("ERR-USR-005", ["Các bậc giá không chồng lấn"], 400);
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

  const pickupPointIds =
    "pickupPointIds" in raw && raw.pickupPointIds !== undefined
      ? normalizePickupPointIds(raw.pickupPointIds)
      : undefined;

  const parsed = createItemInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Thông tin tin đăng"], 400);
  }

  return {
    ...parsed.data,
    ...(pickupPointIds !== undefined ? { pickupPointIds } : {}),
  };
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

// US-003 (E1-F3 / E4-F4-T5 #291): Schema cập nhật / lưu trữ tin đã đăng & lịch bảo trì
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
    pricePerDayVnd: z.number().int().positive("Giá thuê mỗi ngày phải lớn hơn 0"),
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
  depositPercent: z
    .number()
    .int()
    .min(DEPOSIT_MIN_PERCENT, "Mức cọc phải từ 20% đến 50%")
    .max(DEPOSIT_MAX_PERCENT, "Mức cọc phải từ 20% đến 50%")
    .optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  rateTiers: z.array(rateTierInputSchema).min(1).optional(),
  photos: z
    .array(itemPhotoInputSchema)
    .min(MIN_ITEM_PHOTOS, "Tin đăng phải có tối thiểu 1 ảnh")
    .max(MAX_ITEM_PHOTOS, "Tin đăng chỉ được tối đa 10 ảnh")
    .optional(),
  availabilityRanges: z.array(dateRangeSchema).optional(),
  blockedRanges: z.array(dateRangeSchema).optional(),
  pickupPointIds: z.array(z.coerce.number().int().positive()).min(1).optional(),
});

/**
 * Kiểm tra dữ liệu cập nhật tin đăng (US-003 / #288 / #291):
 * - Nếu gửi `description` hoặc `condition` thì không được rỗng/chỉ khoảng trắng/null (ERR-USR-005).
 * - Nếu gửi `photos` thì phải từ 1–10 URL hợp lệ theo quy tắc Q7 (không trỏ vào `/api/uploads/...`).
 * - Giá trị thay thế hoặc giá thuê <= 0 trả ERR-USR-006; mức cọc ngoài 20–50% trả ERR-USR-014.
 * - Kiểm tra bậc giá, khung ngày mở (`availabilityRanges`) và khung ngày bảo trì (`blockedRanges`) không chồng lấn.
 */
export function parseUpdateItemInput(
  input: unknown,
  todayUtc: string = getTodayUtcDateString(),
): UpdateItemInput {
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

  if ("replacementValueVnd" in raw && raw.replacementValueVnd !== undefined) {
    const replacementValueVnd = Number(raw.replacementValueVnd);
    if (!Number.isSafeInteger(replacementValueVnd) || replacementValueVnd <= 0) {
      throw new AppError("ERR-USR-006");
    }
  }

  if ("rateTiers" in raw && raw.rateTiers !== undefined) {
    if (!Array.isArray(raw.rateTiers) || raw.rateTiers.length < 1) {
      throw new AppError("ERR-USR-005", ["Bậc giá thuê"], 400);
    }
    const parsedTiers: Array<{ minDays: number; maxDays?: number | null }> = [];
    for (const tier of raw.rateTiers) {
      if (!tier || typeof tier !== "object" || Array.isArray(tier)) {
        throw new AppError("ERR-USR-005", ["Bậc giá thuê"], 400);
      }
      const price = Number((tier as Record<string, unknown>).pricePerDayVnd);
      if (!Number.isSafeInteger(price) || price <= 0) {
        throw new AppError("ERR-USR-006");
      }
      const checked = rateTierInputSchema.safeParse(tier);
      if (!checked.success) {
        throw new AppError("ERR-USR-005", ["Bậc giá thuê"], 400);
      }
      parsedTiers.push(checked.data);
    }
    validateRateTiersNoOverlap(parsedTiers);
  }

  if ("depositPercent" in raw && raw.depositPercent !== undefined) {
    const depositPercent = Number(raw.depositPercent);
    if (
      !Number.isSafeInteger(depositPercent) ||
      depositPercent < DEPOSIT_MIN_PERCENT ||
      depositPercent > DEPOSIT_MAX_PERCENT
    ) {
      throw new AppError("ERR-USR-014");
    }
  }

  let parsedAvailability: DateRangeInput[] = [];
  if ("availabilityRanges" in raw && raw.availabilityRanges !== undefined) {
    if (!Array.isArray(raw.availabilityRanges)) {
      throw new AppError("ERR-USR-005", ["Khung ngày rảnh"], 400);
    }
    if (raw.availabilityRanges.length > 0) {
      parsedAvailability = validateDateRanges(
        raw.availabilityRanges,
        todayUtc,
        "Khung ngày rảnh không chồng lấn",
      );
    }
  }

  let parsedBlocked: DateRangeInput[] = [];
  if ("blockedRanges" in raw && raw.blockedRanges !== undefined) {
    if (!Array.isArray(raw.blockedRanges)) {
      throw new AppError("ERR-USR-005", ["Khung ngày bảo trì"], 400);
    }
    if (raw.blockedRanges.length > 0) {
      parsedBlocked = validateDateRanges(
        raw.blockedRanges,
        todayUtc,
        "Khung ngày bảo trì không chồng lấn",
      );
    }
  }

  if (parsedAvailability.length > 0 && parsedBlocked.length > 0) {
    const availSet = new Set(
      expandAvailabilityRanges(parsedAvailability).map((d) =>
        d.toISOString().slice(0, 10),
      ),
    );
    const hasConflict = expandAvailabilityRanges(parsedBlocked).some((d) =>
      availSet.has(d.toISOString().slice(0, 10)),
    );
    if (hasConflict) {
      throw new AppError(
        "ERR-USR-005",
        ["Khung ngày mở cho thuê và ngày bảo trì không được trùng nhau"],
        400,
      );
    }
  }

  const pickupPointIds =
    "pickupPointIds" in raw && raw.pickupPointIds !== undefined
      ? normalizePickupPointIds(raw.pickupPointIds)
      : undefined;

  const parsed = updateItemSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", ["Dữ liệu cập nhật"], 400);
  }

  return {
    ...parsed.data,
    ...(pickupPointIds !== undefined ? { pickupPointIds } : {}),
  };
}

export const itemIdParamSchema = z.object({
  id: z.coerce.number().int().positive("Mã thiết bị không hợp lệ"),
});

export type RateTierInput = z.infer<typeof rateTierInputSchema>;
export type ItemPhotoInput = z.infer<typeof itemPhotoInputSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export type FieldErrors = Record<string, string>;

export interface CreateItemFormValues {
  readonly title: string;
  readonly categoryId: string;
  readonly description: string;
  readonly condition: string;
  readonly pricePerDayVnd: string;
  readonly replacementValueVnd: string;
  readonly depositPercent: string;
  readonly photoUrls: readonly string[];
  readonly availabilityRanges: readonly {
    readonly startDate: string;
    readonly endDate: string;
  }[];
  readonly pickupPointIds?: readonly number[];
}

export interface UpdateItemFormValues {
  readonly title: string;
  readonly condition: string;
  readonly description: string;
  readonly replacementValueVnd: string;
  readonly depositPercent: string;
  readonly rateTiers: readonly {
    readonly minDays: string;
    readonly maxDays: string;
    readonly pricePerDayVnd: string;
  }[];
  readonly photosText: string;
  readonly availStart: string;
  readonly availEnd: string;
  readonly blockStart: string;
  readonly blockEnd: string;
  readonly pickupPointIds?: readonly number[];
}

function validateDateRangePair(
  startRaw: string,
  endRaw: string,
  todayUtc: string,
  startKey: string,
  endKey: string,
  errors: FieldErrors,
): { startDate: string; endDate: string } | null {
  const startDate = startRaw.trim();
  const endDate = endRaw.trim();
  let startValid = false;
  let hasError = false;

  if (!startDate) {
    errors[startKey] = "Vui lòng chọn ngày bắt đầu.";
    hasError = true;
  } else if (!calendarDateSchema.safeParse(startDate).success) {
    errors[startKey] = "Ngày bắt đầu không hợp lệ.";
    hasError = true;
  } else if (startDate < todayUtc) {
    errors[startKey] = "Ngày bắt đầu phải từ hôm nay trở đi.";
    startValid = true;
    hasError = true;
  } else {
    startValid = true;
  }

  if (!endDate) {
    errors[endKey] = "Vui lòng chọn ngày kết thúc.";
    hasError = true;
  } else if (!calendarDateSchema.safeParse(endDate).success) {
    errors[endKey] = "Ngày kết thúc không hợp lệ.";
    hasError = true;
  } else if (startValid && endDate < startDate) {
    errors[endKey] = "Ngày kết thúc không được trước ngày bắt đầu.";
    hasError = true;
  }

  return hasError ? null : { startDate, endDate };
}

/**
 * Kiểm tra độc lập từng trường trên form đăng tin để hiển thị lỗi inline cho tất cả ô sai.
 */
export function validateCreateItemFields(
  values: CreateItemFormValues,
  options?: { requirePickupPoint?: boolean; todayUtc?: string },
): FieldErrors {
  const errors: FieldErrors = {};
  const todayUtc = options?.todayUtc ?? getTodayUtcDateString();

  const title = values.title.trim();
  if (!title) {
    errors.title = "Vui lòng nhập tiêu đề thiết bị.";
  } else if (title.length > 160) {
    errors.title = "Tiêu đề không được vượt quá 160 ký tự.";
  }

  const categoryIdRaw = values.categoryId.trim();
  const categoryId = Number(categoryIdRaw);
  if (!categoryIdRaw || !Number.isSafeInteger(categoryId) || categoryId < 1) {
    errors.categoryId = "Vui lòng chọn danh mục thiết bị.";
  }

  const description = values.description.trim();
  if (!description) {
    errors.description = "Vui lòng nhập mô tả chi tiết.";
  } else if (description.length > 4000) {
    errors.description = "Mô tả không được vượt quá 4000 ký tự.";
  }

  const condition = values.condition.trim();
  if (!condition) {
    errors.condition = "Vui lòng nhập tình trạng thiết bị.";
  } else if (condition.length > 1000) {
    errors.condition = "Tình trạng thiết bị không được vượt quá 1000 ký tự.";
  }

  const priceRaw = values.pricePerDayVnd.trim();
  const pricePerDayVnd = Number(priceRaw);
  if (!priceRaw) {
    errors.pricePerDayVnd = "Vui lòng nhập giá thuê mỗi ngày.";
  } else if (!Number.isSafeInteger(pricePerDayVnd) || pricePerDayVnd <= 0) {
    errors.pricePerDayVnd = "Giá thuê mỗi ngày phải là số nguyên lớn hơn 0.";
  }

  const replacementRaw = values.replacementValueVnd.trim();
  const replacementValueVnd = Number(replacementRaw);
  if (!replacementRaw) {
    errors.replacementValueVnd = "Vui lòng nhập giá trị thay thế.";
  } else if (
    !Number.isSafeInteger(replacementValueVnd) ||
    replacementValueVnd <= 0
  ) {
    errors.replacementValueVnd = "Giá trị thay thế phải là số nguyên lớn hơn 0.";
  }

  const depositRaw = values.depositPercent.trim();
  const depositPercent = Number(depositRaw);
  if (!depositRaw) {
    errors.depositPercent = "Vui lòng nhập mức cọc (%).";
  } else if (
    !Number.isSafeInteger(depositPercent) ||
    depositPercent < DEPOSIT_MIN_PERCENT ||
    depositPercent > DEPOSIT_MAX_PERCENT
  ) {
    errors.depositPercent = "Mức cọc phải từ 20% đến 50% giá trị kê khai.";
  }

  let nonEmptyPhotoCount = 0;
  for (let i = 0; i < values.photoUrls.length; i++) {
    const trimmed = values.photoUrls[i].trim();
    if (!trimmed) continue;
    nonEmptyPhotoCount += 1;
    if (!isValidItemPhotoUrl(trimmed)) {
      errors[`photoUrls.${i}`] = isConditionUploadUrl(trimmed)
        ? "Không dùng đường dẫn ảnh biên bản bàn giao làm ảnh tin đăng."
        : "URL ảnh không hợp lệ (dùng http://, https:// hoặc đường dẫn /...).";
    }
  }
  if (nonEmptyPhotoCount === 0) {
    if (values.photoUrls.length > 0) {
      errors["photoUrls.0"] = "Vui lòng nhập ít nhất 1 URL ảnh thiết bị.";
    } else {
      errors.photoUrls = "Vui lòng tải lên ít nhất 1 ảnh thiết bị.";
    }
  } else if (nonEmptyPhotoCount > MAX_ITEM_PHOTOS) {
    errors.photoUrls = "Tin đăng chỉ được tối đa 10 ảnh.";
  }

  if (values.availabilityRanges.length === 0) {
    errors.availabilityRanges = "Vui lòng thêm ít nhất một khung ngày cho thuê.";
  } else {
    const validRanges: Array<{
      index: number;
      startDate: string;
      endDate: string;
    }> = [];
    for (let i = 0; i < values.availabilityRanges.length; i++) {
      const range = values.availabilityRanges[i];
      const valid = validateDateRangePair(
        range.startDate,
        range.endDate,
        todayUtc,
        `availabilityRanges.${i}.startDate`,
        `availabilityRanges.${i}.endDate`,
        errors,
      );
      if (valid) {
        validRanges.push({ index: i, ...valid });
      }
    }
    const sorted = [...validRanges].sort((a, b) =>
      a.startDate.localeCompare(b.startDate),
    );
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startDate <= sorted[i - 1].endDate) {
        const key = `availabilityRanges.${sorted[i].index}.startDate`;
        if (!errors[key]) {
          errors[key] = "Khung ngày này bị chồng lấn với khung ngày khác.";
        }
      }
    }
  }

  if (
    options?.requirePickupPoint &&
    (!values.pickupPointIds || values.pickupPointIds.length === 0)
  ) {
    errors.pickupPointIds = "Vui lòng chọn ít nhất một điểm nhận đồ công khai.";
  }

  return errors;
}

/**
 * Kiểm tra độc lập từng trường trên form chỉnh sửa tin & lịch để hiển thị lỗi inline.
 */
export function validateUpdateItemFields(
  values: UpdateItemFormValues,
  options?: { requirePickupPoint?: boolean; todayUtc?: string },
): FieldErrors {
  const errors: FieldErrors = {};
  const todayUtc = options?.todayUtc ?? getTodayUtcDateString();

  const title = values.title.trim();
  if (!title) {
    errors.title = "Vui lòng nhập tiêu đề thiết bị.";
  } else if (title.length < 3) {
    errors.title = "Tiêu đề phải có tối thiểu 3 ký tự.";
  } else if (title.length > 200) {
    errors.title = "Tiêu đề không được vượt quá 200 ký tự.";
  }

  const condition = values.condition.trim();
  if (!condition) {
    errors.condition = "Vui lòng nhập tình trạng thiết bị.";
  } else if (condition.length > 1000) {
    errors.condition = "Tình trạng thiết bị không được vượt quá 1000 ký tự.";
  }

  const description = values.description.trim();
  if (!description) {
    errors.description = "Vui lòng nhập mô tả chi tiết.";
  } else if (description.length > 4000) {
    errors.description = "Mô tả không được vượt quá 4000 ký tự.";
  }

  const replacementRaw = values.replacementValueVnd.trim();
  const replacementValueVnd = Number(replacementRaw);
  if (!replacementRaw) {
    errors.replacementValueVnd = "Vui lòng nhập giá trị thay thế.";
  } else if (
    !Number.isSafeInteger(replacementValueVnd) ||
    replacementValueVnd <= 0
  ) {
    errors.replacementValueVnd = "Giá trị thay thế phải là số nguyên lớn hơn 0.";
  }

  const depositRaw = values.depositPercent.trim();
  const depositPercent = Number(depositRaw);
  if (!depositRaw) {
    errors.depositPercent = "Vui lòng nhập mức cọc (%).";
  } else if (
    !Number.isSafeInteger(depositPercent) ||
    depositPercent < DEPOSIT_MIN_PERCENT ||
    depositPercent > DEPOSIT_MAX_PERCENT
  ) {
    errors.depositPercent = "Mức cọc phải từ 20% đến 50% giá trị kê khai.";
  }

  if (values.rateTiers.length === 0) {
    errors.rateTiers = "Vui lòng nhập ít nhất một bậc giá thuê.";
  } else {
    const validTiers: Array<{
      index: number;
      minDays: number;
      maxDays: number | null;
    }> = [];
    for (let i = 0; i < values.rateTiers.length; i++) {
      const tier = values.rateTiers[i];
      const minRaw = tier.minDays.trim();
      const maxRaw = tier.maxDays.trim();
      const priceRaw = tier.pricePerDayVnd.trim();

      const minDays = Number(minRaw);
      const minValid =
        minRaw !== "" && Number.isSafeInteger(minDays) && minDays >= 1;
      if (!minRaw) {
        errors[`rateTiers.${i}.minDays`] = "Nhập số ngày tối thiểu.";
      } else if (!minValid) {
        errors[`rateTiers.${i}.minDays`] =
          "Số ngày tối thiểu phải từ 1 trở lên.";
      }

      let maxDays: number | null = null;
      let maxValid = true;
      if (maxRaw !== "") {
        const parsedMax = Number(maxRaw);
        if (!Number.isSafeInteger(parsedMax) || parsedMax < 1) {
          errors[`rateTiers.${i}.maxDays`] =
            "Số ngày tối đa phải từ 1 trở lên.";
          maxValid = false;
        } else if (minValid && parsedMax < minDays) {
          errors[`rateTiers.${i}.maxDays`] =
            "Số ngày tối đa phải lớn hơn hoặc bằng số ngày tối thiểu.";
          maxValid = false;
        } else {
          maxDays = parsedMax;
        }
      }

      const pricePerDayVnd = Number(priceRaw);
      if (!priceRaw) {
        errors[`rateTiers.${i}.pricePerDayVnd`] = "Nhập giá thuê mỗi ngày.";
      } else if (!Number.isSafeInteger(pricePerDayVnd) || pricePerDayVnd <= 0) {
        errors[`rateTiers.${i}.pricePerDayVnd`] =
          "Giá thuê mỗi ngày phải lớn hơn 0.";
      }

      if (minValid && maxValid) {
        validTiers.push({ index: i, minDays, maxDays });
      }
    }

    const sortedTiers = [...validTiers].sort((a, b) => a.minDays - b.minDays);
    for (let i = 1; i < sortedTiers.length; i++) {
      const prev = sortedTiers[i - 1];
      const curr = sortedTiers[i];
      if (prev.maxDays == null || curr.minDays <= prev.maxDays) {
        const key = `rateTiers.${curr.index}.minDays`;
        if (!errors[key]) {
          errors[key] = "Bậc giá này bị chồng lấn với bậc giá khác.";
        }
      }
    }
  }

  const photoUrls = values.photosText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (photoUrls.length < MIN_ITEM_PHOTOS) {
    errors.photos = "Tin đăng phải có tối thiểu 1 ảnh.";
  } else if (photoUrls.length > MAX_ITEM_PHOTOS) {
    errors.photos = "Tin đăng chỉ được tối đa 10 ảnh.";
  } else if (photoUrls.some((url) => !isValidItemPhotoUrl(url))) {
    errors.photos =
      "Có URL ảnh không hợp lệ (dùng http://, https:// hoặc đường dẫn /...).";
  }

  const availRange =
    values.availStart.trim() || values.availEnd.trim()
      ? validateDateRangePair(
          values.availStart,
          values.availEnd,
          todayUtc,
          "availStart",
          "availEnd",
          errors,
        )
      : null;

  const blockRange =
    values.blockStart.trim() || values.blockEnd.trim()
      ? validateDateRangePair(
          values.blockStart,
          values.blockEnd,
          todayUtc,
          "blockStart",
          "blockEnd",
          errors,
        )
      : null;

  if (
    availRange &&
    blockRange &&
    availRange.startDate <= blockRange.endDate &&
    blockRange.startDate <= availRange.endDate
  ) {
    errors.blockStart =
      "Khung ngày bảo trì không được trùng với khung ngày mở cho thuê.";
  }

  if (
    options?.requirePickupPoint &&
    (!values.pickupPointIds || values.pickupPointIds.length === 0)
  ) {
    errors.pickupPointIds = "Vui lòng chọn ít nhất một điểm nhận đồ công khai.";
  }

  return errors;
}

/**
 * Tóm tắt lỗi cho banner đầu form; khi chỉ có 1 lỗi sẽ trả đúng câu lỗi đó.
 */
export function summarizeFieldErrors(errors: FieldErrors): string | null {
  const messages = Object.values(errors);
  if (messages.length === 0) return null;
  if (messages.length === 1) return messages[0];
  return `Vui lòng kiểm tra lại ${messages.length} mục đang có lỗi bên dưới.`;
}
