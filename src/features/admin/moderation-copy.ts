const FALLBACK_ERROR = "Hệ thống gặp sự cố. Vui lòng thử lại sau.";

export function moderationErrorText(message?: string) {
  return (message ?? FALLBACK_ERROR)
    .replace(/\s*Mã lỗi:\s*ERR-[A-Z]+-\d+\.?$/u, "")
    .replaceAll("Lượt thuê", "Đơn thuê")
    .replaceAll("lượt thuê", "đơn thuê");
}
