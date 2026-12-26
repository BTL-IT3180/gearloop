/** Múi giờ nghiệp vụ Việt Nam (Asia/Ho_Chi_Minh, UTC+7, không có giờ mùa hè). */
export const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Mốc bắt đầu ngày nhận đồ `YYYY-MM-DD` theo giờ Việt Nam:
 * 00:00 Asia/Ho_Chi_Minh = 17:00Z ngày hôm trước.
 */
export function getVietnamStartOfDayMs(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00.000Z`).getTime() - VIETNAM_UTC_OFFSET_MS;
}
