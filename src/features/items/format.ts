// Định dạng tiếng Việt dùng chung cho trang danh sách và trang chi tiết tin cho thuê.
// Tiền luôn là Int VND; ngày luôn là chuỗi UTC YYYY-MM-DD.

const vndFormatter = new Intl.NumberFormat("vi-VN");
const dayFormatter = new Intl.NumberFormat("vi-VN", { useGrouping: false });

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
  const [year, month, date] = day.split("-");
  if (!year || !month || !date) return day;
  return `${date}/${month}/${year}`;
}

// Khung ngày: cùng ngày thì chỉ hiện một mốc, khác ngày thì nối bằng dải gạch.
export function formatDayRange(from: string, to: string): string {
  return from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;
}