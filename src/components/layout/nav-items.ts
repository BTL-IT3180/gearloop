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
  readonly enabled?: boolean;
}

export const ROLE_NAVIGATION: Record<UserRole, readonly NavLinkItem[]> = {
  RENTER: [
    { label: "Tin cho thuê", href: "/items", enabled: true },
    { label: "Đơn thuê của tôi", href: "/bookings", enabled: true },
    { label: "Tiền cọc", href: "/deposits", enabled: true },
    { label: "Ví phiếu giảm giá", href: "/vouchers", enabled: true },
    { label: "Khiếu nại", href: "/claims" },
  ],
  OWNER: [
    { label: "Tin cho thuê của tôi", href: "/my-items", enabled: true },
    { label: "Tiền cọc", href: "/deposits", enabled: true },
    { label: "Yêu cầu thuê", href: "/requests", enabled: true },
    { label: "+ Đăng tin mới", href: "/items/new", enabled: true },
  ],
  ADMIN: [
    { label: "Người dùng", href: "/admin/users", enabled: true },
    { label: "Tin đăng", href: "/admin/items", enabled: true },
    { label: "Danh mục & Checklist", href: "/admin/categories" },
    { label: "Khiếu nại", href: "/disputes", enabled: true },
    { label: "Nhật ký kiểm toán", href: "/admin/audit-logs", enabled: true },
  ],
} as const;
