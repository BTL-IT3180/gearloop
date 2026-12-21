// Module định dạng tiếng Việt dùng chung toàn ứng dụng (E5-F1-T5 #420).
// Tiền luôn là Int VND; ngày luôn là chuỗi UTC YYYY-MM-DD; thời điểm dùng Asia/Ho_Chi_Minh.

const vndFormatter = new Intl.NumberFormat("vi-VN");
const dayFormatter = new Intl.NumberFormat("vi-VN", { useGrouping: false });

const vnCalendarDayFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

const vnDateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

const vnDateTimeSecondsFormatter = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Asia/Ho_Chi_Minh",
});

const vnShortDateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

// "1.250.000 ₫"; giá chưa niêm yết báo rõ thay vì hiện số 0 gây hiểu nhầm.
export function formatVnd(amountVnd: number | null): string {
  if (amountVnd === null || !Number.isFinite(amountVnd)) return "Đang cập nhật";
  return `${vndFormatter.format(Math.round(amountVnd))} ₫`;
}

export function formatPercent(percent: number): string {
  if (!Number.isFinite(percent)) return "Đang cập nhật";
  return `${dayFormatter.format(Math.round(percent))}%`;
}

// "2026-11-30" → "30/11/2026"
export function formatDay(day: string): string {
  const iso = day.slice(0, 10);
  const [year, month, date] = iso.split("-");
  if (!year || !month || !date) return day;
  return `${date}/${month}/${year}`;
}

// Khung ngày: cùng ngày thì chỉ hiện một mốc, khác ngày thì nối bằng dải gạch.
export function formatDayRange(from: string, to: string): string {
  return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
}

function toValidDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Ngày theo giờ Việt Nam đối với timestamp, khác với ngày UTC thuần từ lịch.
export function formatLocalDay(value: Date | string): string {
  const date = toValidDate(value);
  return date ? vnCalendarDayFormatter.format(date) : "";
}

export function formatDateTime(value: Date | string): string {
  const date = toValidDate(value);
  if (!date) return typeof value === "string" ? value : "";
  return vnDateTimeFormatter.format(date);
}

export function formatDateTimeWithSeconds(value: Date | string): string {
  const date = toValidDate(value);
  if (!date) return typeof value === "string" ? value : "";
  return vnDateTimeSecondsFormatter.format(date);
}

export function formatShortDateTime(value: Date | string): string {
  const date = toValidDate(value);
  if (!date) return "";
  return vnShortDateTimeFormatter.format(date);
}
