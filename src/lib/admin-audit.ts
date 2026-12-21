export const MODERATION_AUDIT_ACTIONS = [
  "user.lock",
  "user.unlock",
  "item.suspend",
  "item.restore",
  "claim.start_review",
  "claim.resolve",
] as const;

export const AUDIT_ACTION_LABELS: Readonly<Record<string, string>> = {
  "user.lock": "Khóa tài khoản",
  "user.unlock": "Mở khóa tài khoản",
  "item.suspend": "Ẩn tin đăng",
  "item.restore": "Bỏ ẩn tin đăng",
  "claim.start_review": "Xem xét khiếu nại",
  "claim.resolve": "Phân xử khiếu nại",
  "booking.create": "Tạo yêu cầu thuê",
  "booking.approve": "Duyệt yêu cầu thuê",
  "booking.reject": "Từ chối yêu cầu thuê",
  "booking.cancel_by_renter": "Người thuê hủy đơn",
  "booking.cancel_by_owner": "Chủ đồ hủy đơn",
  "booking.pickup": "Xác nhận nhận đồ",
  "booking.return": "Xác nhận trả đồ",
  "ledger.auto_release": "Tự động nhả cọc 48h",
};
