// Tiện ích ngày thuần chuỗi (YYYY-MM-DD <-> dd/mm/yyyy), không phụ thuộc locale trình duyệt.

export const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const DMY_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

export const VI_MONTH_NAMES = [
  "Tháng 1",
  "Tháng 2",
  "Tháng 3",
  "Tháng 4",
  "Tháng 5",
  "Tháng 6",
  "Tháng 7",
  "Tháng 8",
  "Tháng 9",
  "Tháng 10",
  "Tháng 11",
  "Tháng 12",
] as const;

// Thứ tự Thứ 2 -> Chủ nhật theo lịch Việt Nam.
export const VI_WEEKDAY_LABELS = [
  "T2",
  "T3",
  "T4",
  "T5",
  "T6",
  "T7",
  "CN",
] as const;

export type YearMonth = {
  readonly year: number;
  readonly month: number; // 1..12
};

export type CalendarCell = {
  readonly iso: string;
  readonly day: number;
  readonly inCurrentMonth: boolean;
};

export type DateRangeValidationResult =
  | { readonly valid: true; readonly fromIso: string; readonly toIso: string }
  | { readonly valid: false; readonly error: string };

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Lấy ngày hôm nay theo giờ cục bộ của trình duyệt/máy người dùng dưới dạng YYYY-MM-DD.
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Kiểm tra chuỗi YYYY-MM-DD có phải ngày lịch hợp lệ không.
 */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/**
 * Chuyển YYYY-MM-DD sang dd/mm/yyyy (không phụ thuộc locale trình duyệt).
 */
export function isoToDmy(iso: string): string {
  const trimmed = iso.trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return "";
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

/**
 * Phân tích chuỗi dd/mm/yyyy thành YYYY-MM-DD; trả về null nếu sai định dạng hoặc không tồn tại trên lịch.
 */
export function parseDmyToIso(dmy: string): string | null {
  const trimmed = dmy.trim();
  const match = DMY_DATE_RE.exec(trimmed);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * So sánh 2 chuỗi YYYY-MM-DD hợp lệ (<0 nếu a < b, 0 nếu bằng, >0 nếu a > b).
 */
export function compareIsoDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function isPastDate(iso: string, minDateIso: string): boolean {
  if (!isValidIsoDate(iso) || !isValidIsoDate(minDateIso)) return false;
  return compareIsoDates(iso, minDateIso) < 0;
}

export function isoToYearMonth(iso: string): YearMonth | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return { year, month };
}

export function shiftYearMonth(ym: YearMonth, deltaMonths: number): YearMonth {
  const zeroBased = ym.year * 12 + (ym.month - 1) + deltaMonths;
  const year = Math.floor(zeroBased / 12);
  const month = (zeroBased % 12 + 12) % 12 + 1;
  return { year, month };
}

export function compareYearMonth(a: YearMonth, b: YearMonth): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
}

export function formatMonthHeading(ym: YearMonth): string {
  return `${VI_MONTH_NAMES[ym.month - 1]}, ${ym.year}`;
}

/**
 * Tạo lưới 42 ô (6 tuần x 7 ngày, bắt đầu từ Thứ 2) cho một tháng trên lịch.
 */
export function buildCalendarMonth(ym: YearMonth): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(ym.year, ym.month - 1, 1));
  // getUTCDay(): 0 = CN, 1 = T2 ... 6 = T7 -> chuyển sang 0 = T2 ... 6 = CN
  const leadingDays = (firstDayUtc.getUTCDay() + 6) % 7;
  const startUtc = new Date(Date.UTC(ym.year, ym.month - 1, 1 - leadingDays));

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const current = new Date(startUtc.getTime());
    current.setUTCDate(startUtc.getUTCDate() + i);
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    cells.push({
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      day,
      inCurrentMonth: year === ym.year && month === ym.month,
    });
  }
  return cells;
}

/**
 * Kiểm tra cặp ngày nhận / ngày trả (chuỗi dd/mm/yyyy) ở phía client.
 * - Bắt buộc đủ 2 ngày khi submit (`requireBoth = true`).
 * - Đúng định dạng dd/mm/yyyy và tồn tại trên lịch.
 * - Không cho phép ngày trước `minDateIso`.
 * - Ngày trả >= Ngày nhận.
 */
export function validateDateRangeInput(params: {
  readonly fromText: string;
  readonly toText: string;
  readonly minDateIso: string;
  readonly startLabel?: string;
  readonly endLabel?: string;
  readonly requireBoth?: boolean;
}): DateRangeValidationResult {
  const startLabel = params.startLabel ?? "Ngày nhận";
  const endLabel = params.endLabel ?? "Ngày trả";
  const requireBoth = params.requireBoth ?? true;
  const trimmedFrom = params.fromText.trim();
  const trimmedTo = params.toText.trim();

  if (requireBoth && !trimmedFrom) {
    return {
      valid: false,
      error: `Vui lòng chọn ${startLabel} theo định dạng dd/mm/yyyy.`,
    };
  }
  if (requireBoth && !trimmedTo) {
    return {
      valid: false,
      error: `Vui lòng chọn ${endLabel} theo định dạng dd/mm/yyyy.`,
    };
  }

  const fromIso = trimmedFrom ? parseDmyToIso(trimmedFrom) : "";
  if (trimmedFrom && !fromIso) {
    return {
      valid: false,
      error: `${startLabel} không hợp lệ. Vui lòng nhập theo định dạng dd/mm/yyyy.`,
    };
  }

  const toIso = trimmedTo ? parseDmyToIso(trimmedTo) : "";
  if (trimmedTo && !toIso) {
    return {
      valid: false,
      error: `${endLabel} không hợp lệ. Vui lòng nhập theo định dạng dd/mm/yyyy.`,
    };
  }

  if (fromIso && isPastDate(fromIso, params.minDateIso)) {
    return {
      valid: false,
      error: `${startLabel} không thể là ngày trong quá khứ.`,
    };
  }
  if (toIso && isPastDate(toIso, params.minDateIso)) {
    return {
      valid: false,
      error: `${endLabel} không thể là ngày trong quá khứ.`,
    };
  }

  if (fromIso && toIso && compareIsoDates(toIso, fromIso) < 0) {
    return {
      valid: false,
      error: `${endLabel} phải sau hoặc bằng ${startLabel}.`,
    };
  }

  return {
    valid: true,
    fromIso: fromIso ?? "",
    toIso: toIso ?? "",
  };
}
