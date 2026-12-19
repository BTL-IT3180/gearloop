import { AppError } from "../../server/errors";
import { countInclusiveDays, DAY_MS, toUtcDate } from "./booking";
import { calendarDateSchema } from "./date-range";
import { getTodayUtcDateString } from "./item";

export const MAX_UTILIZATION_WINDOW_DAYS = 90;
export const DEFAULT_UTILIZATION_WINDOW_DAYS = 30;
export const DEFAULT_UTILIZATION_PAGE_SIZE = 20;
export const MAX_UTILIZATION_PAGE_SIZE = 50;

export type OwnerUtilizationQuery = {
  from: string;
  to: string;
  itemId?: number;
  page: number;
  limit: number;
};

export type UtilizationMetrics = {
  utilizationPercent: number | null;
  utilizationLabel: string;
};

function shiftUtcDate(dateStr: string, offsetDays: number): string {
  const shifted = new Date(toUtcDate(dateStr).getTime() + offsetDays * DAY_MS);
  return shifted.toISOString().slice(0, 10);
}

function readParam(
  source: URLSearchParams | Record<string, unknown>,
  key: string,
): unknown {
  if (source instanceof URLSearchParams) {
    const value = source.get(key);
    return value === null ? undefined : value;
  }
  return source[key];
}

function parseOptionalPositiveInt(
  raw: unknown,
  label: string,
): number | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return undefined;
  }
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError("ERR-USR-005", [label], 400);
  }
  const parsed = Number(str);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new AppError("ERR-USR-005", [label], 400);
  }
  return parsed;
}

/**
 * Kiểm tra tham số truy vấn thống kê mức độ sử dụng đồ của Owner (US-017 / #318):
 * - Khoảng ngày nằm trong tối đa 90 ngày quá khứ tính tới `todayUtc` (bao gồm cả 2 đầu).
 * - `from > to` hoặc sai định dạng ngày -> `ERR-USR-003`.
 * - Vượt quá 90 ngày, có ngày ngoài cửa sổ quá khứ, hoặc `limit > 50` -> `ERR-USR-005`.
 */
export function parseOwnerUtilizationQuery(
  raw: URLSearchParams | Record<string, unknown>,
  todayUtc: string = getTodayUtcDateString(),
): OwnerUtilizationQuery {
  const earliestAllowed = shiftUtcDate(
    todayUtc,
    -(MAX_UTILIZATION_WINDOW_DAYS - 1),
  );

  const rawFrom = readParam(raw, "from");
  const rawTo = readParam(raw, "to");

  const hasFrom =
    rawFrom !== undefined && rawFrom !== null && String(rawFrom).trim() !== "";
  const hasTo =
    rawTo !== undefined && rawTo !== null && String(rawTo).trim() !== "";

  let to: string;
  if (hasTo) {
    const parsedTo = calendarDateSchema.safeParse(String(rawTo).trim());
    if (!parsedTo.success) {
      throw new AppError("ERR-USR-003");
    }
    to = parsedTo.data;
  } else {
    to = todayUtc;
  }

  let from: string;
  if (hasFrom) {
    const parsedFrom = calendarDateSchema.safeParse(String(rawFrom).trim());
    if (!parsedFrom.success) {
      throw new AppError("ERR-USR-003");
    }
    from = parsedFrom.data;
  } else {
    const defaultFrom = shiftUtcDate(to, -(DEFAULT_UTILIZATION_WINDOW_DAYS - 1));
    from = defaultFrom < earliestAllowed ? earliestAllowed : defaultFrom;
  }

  if (from > to) {
    throw new AppError("ERR-USR-003");
  }

  const totalDays = countInclusiveDays(from, to);
  if (
    totalDays > MAX_UTILIZATION_WINDOW_DAYS ||
    from < earliestAllowed ||
    to > todayUtc
  ) {
    throw new AppError(
      "ERR-USR-005",
      ["Khoảng ngày thống kê (tối đa 90 ngày trong quá khứ)"],
      400,
    );
  }

  const itemId = parseOptionalPositiveInt(readParam(raw, "itemId"), "Mã thiết bị");
  const page =
    parseOptionalPositiveInt(readParam(raw, "page"), "Trang") ?? 1;
  const limit =
    parseOptionalPositiveInt(
      readParam(raw, "limit"),
      "Số thiết bị mỗi trang (tối đa 50)",
    ) ?? DEFAULT_UTILIZATION_PAGE_SIZE;

  if (limit > MAX_UTILIZATION_PAGE_SIZE) {
    throw new AppError(
      "ERR-USR-005",
      ["Số thiết bị mỗi trang (tối đa 50)"],
      400,
    );
  }

  return {
    from,
    to,
    ...(itemId !== undefined ? { itemId } : {}),
    page,
    limit,
  };
}

/**
 * Công thức BR-017-01: `bookedDays / (bookedDays + freeDays)`.
 * Bỏ qua `blockedDays` và ngày thiếu dữ liệu; mẫu số bằng 0 trả `null` / `"N/A"`.
 */
export function computeUtilizationMetrics(counts: {
  bookedDays: number;
  freeDays: number;
}): UtilizationMetrics {
  const denominator = counts.bookedDays + counts.freeDays;
  if (denominator <= 0) {
    return {
      utilizationPercent: null,
      utilizationLabel: "N/A",
    };
  }
  const utilizationPercent =
    Math.round((counts.bookedDays / denominator) * 1000) / 10;
  return {
    utilizationPercent,
    utilizationLabel: `${utilizationPercent}%`,
  };
}
