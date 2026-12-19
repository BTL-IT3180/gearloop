import { AppError } from "../../server/errors";
import { calendarDateSchema } from "./date-range";

export const MAX_SAVED_SEARCH_ALERTS_PER_RENTER = 20;
export const MAX_SAVED_SEARCH_QUERY_LENGTH = 100;

export type CreateSavedSearchAlertInput = {
  query: string | null;
  categoryId: number | null;
  fromDate: string;
  toDate: string;
  consentAccepted: true;
};

function todayUtcString(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseOptionalQuery(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new AppError("ERR-USR-005", ["Từ khóa tìm kiếm"], 400);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_SAVED_SEARCH_QUERY_LENGTH) {
    throw new AppError(
      "ERR-USR-005",
      [`Từ khóa tìm kiếm (tối đa ${MAX_SAVED_SEARCH_QUERY_LENGTH} ký tự)`],
      400,
    );
  }
  return trimmed;
}

function parseOptionalCategoryId(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new AppError("ERR-USR-005", ["Danh mục hợp lệ"], 400);
  }
  return value;
}

function parseRequiredDate(value: unknown, fieldLabel: string): string {
  const parsed = calendarDateSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError("ERR-USR-005", [fieldLabel], 400);
  }
  return parsed.data;
}

/**
 * Kiểm tra dữ liệu tạo cảnh báo tìm kiếm đã lưu (US-014, E-R6):
 * - Chỉ nhận các trường bộ lọc được người thuê chọn rõ ràng; bỏ qua mọi trường lạ (vị trí, lịch sử...).
 * - Bắt buộc consentAccepted === true (explicit opt-in).
 */
export function parseCreateSavedSearchAlertInput(
  rawInput: unknown,
  todayUtc: string = todayUtcString(),
): CreateSavedSearchAlertInput {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw new AppError("ERR-USR-005", ["Thông tin cảnh báo tìm kiếm"], 400);
  }

  const record = rawInput as Record<string, unknown>;

  if (record.consentAccepted !== true) {
    throw new AppError(
      "ERR-USR-005",
      ["Xác nhận đồng ý lưu tiêu chí tìm kiếm"],
      400,
    );
  }

  const fromDate = parseRequiredDate(record.fromDate, "Ngày bắt đầu");
  const toDate = parseRequiredDate(record.toDate, "Ngày kết thúc");

  if (fromDate < todayUtc) {
    throw new AppError("ERR-USR-002");
  }
  if (toDate < fromDate) {
    throw new AppError("ERR-USR-003");
  }

  const query = parseOptionalQuery(record.query);
  const categoryId = parseOptionalCategoryId(record.categoryId);

  return {
    query,
    categoryId,
    fromDate,
    toDate,
    consentAccepted: true,
  };
}

export function parseSavedSearchAlertId(rawId: unknown): number {
  const value =
    typeof rawId === "number"
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId.trim())
        : NaN;
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new AppError("ERR-USR-005", ["Mã cảnh báo tìm kiếm"], 400);
  }
  return value;
}
