export type UserRole = "ADMIN" | "OWNER" | "RENTER";

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Quản trị viên",
  OWNER: "Chủ thiết bị",
  RENTER: "Người thuê",
};

export const GUEST_ROLE_LABEL = "Khách";

export interface NavLinkItem {
  readonly label: string;
  readonly href: string;
  readonly badge?: string;
  readonly description?: string;
  readonly enabled?: boolean;
}

export const ROLE_NAVIGATION: Record<UserRole, readonly NavLinkItem[]> = {
  RENTER: [
    { label: "Tìm thiết bị", href: "/items", description: "Duyệt và tìm kiếm thiết bị cần thuê", enabled: true },
    { label: "Đơn thuê của tôi", href: "/bookings", description: "Theo dõi trạng thái đơn thuê và cọc", enabled: true },
    { label: "Tiền cọc", href: "/deposits", description: "Xem số dư và lịch sử cọc theo lượt thuê", enabled: true },
    { label: "Ví voucher", href: "/vouchers", description: "Xem các phiếu giảm giá bồi thường khả dụng", enabled: true },
    { label: "Khiếu nại", href: "/claims", description: "Lịch sử khiếu nại và biên bản bàn giao" },
  ],
  OWNER: [
    { label: "Thiết bị của tôi", href: "/my-items", description: "Quản lý kho đồ và lịch rảnh", enabled: true },
    { label: "Tiền cọc", href: "/deposits", description: "Xem số dư và lịch sử cọc theo lượt thuê", enabled: true },
    { label: "Yêu cầu thuê", href: "/requests", badge: "Mới", description: "Duyệt hoặc từ chối các yêu cầu thuê", enabled: true },
    { label: "+ Đăng tin mới", href: "/items/new", description: "Đăng thiết bị mới lên sàn", enabled: true },
  ],
  ADMIN: [
    { label: "Người dùng", href: "/admin/users", description: "Quản lý và khóa/mở tài khoản", enabled: true },
    { label: "Tin đăng", href: "/admin/items", description: "Ẩn hoặc bỏ ẩn tin đăng vi phạm", enabled: true },
    { label: "Danh mục & Checklist", href: "/admin/categories", description: "Cấu hình danh mục và mẫu kiểm tra đồ" },
    { label: "Khiếu nại", href: "/disputes", description: "Xem xét biên bản nhận và trả thiết bị", enabled: true },
    { label: "Nhật ký hệ thống", href: "/admin/audit-logs", description: "Audit trail bất biến", enabled: true },
  ],
} as const;

export const PUBLIC_NAVIGATION: readonly NavLinkItem[] = [
  { label: "Trang chủ", href: "/" },
  { label: "Khám phá thiết bị", href: "/items" },
  { label: "Quy trình & Cọc", href: "/#cach-hoat-dong" },
] as const;
