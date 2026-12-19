# GearLoop — Bộ Wireframe Giao diện (`M-01` → `M-18`)

Bộ wireframe low-fidelity dạng SVG (đen/xám theo khung chuẩn `AppShell`) mô phỏng bố cục, thành phần tương tác, trạng thái kiểm soát lỗi và luồng điều hướng của toàn bộ nền tảng **GearLoop**, đối chiếu với thiết kế storefront [e0-f3-storefront.md](../../planning/sprints/e0-f3-storefront.md) và đặc tả [gearloop_user_story_specs.md](../../user-stories/gearloop_user_story_specs.md).

- **Tổng số:** **16 wireframe màn hình chính** (`M-01` → `M-16`) + **1 sơ đồ luồng chuyển màn hình** ([`screen-flow.svg`](./screen-flow.svg)).
- **2 mục dự kiến (`Coming soon` trong menu `AppShell`):** `M-17` (`/claims` của Renter) và `M-18` (`/admin/categories` của Admin), được thể hiện trên [`screen-flow.svg`](./screen-flow.svg) bằng khung nét đứt không tương tác.

## 1. Sơ đồ luồng chuyển màn hình

- Xem trực tiếp: [docs/design/wireframes/screen-flow.svg](./screen-flow.svg)

## 2. Danh mục wireframe từng màn hình

| Mã | Wireframe (SVG) | Tên màn hình | Vai trò chính | Route Next.js | User Story liên quan | Ghi chú triển khai |
| --- | --- | --- | --- | --- | --- | --- |
| `M-01` | [m01-home.svg](./m01-home.svg) | Trang chủ | Guest / Tất cả | `/` | `E0-F3` | Đã có trên `main` |
| `M-02` | [m02-login.svg](./m02-login.svg) | Đăng nhập | Guest | `/login` | `US-001` | Đã có trên `main` |
| `M-03` | [m03-items-search.svg](./m03-items-search.svg) | Tìm kiếm & danh sách thiết bị | Guest / Tất cả | `/items` | `US-004` | Đã có trên `main` |
| `M-04` | [m04-item-detail-booking.svg](./m04-item-detail-booking.svg) | Chi tiết thiết bị & đặt thuê | Guest / Renter | `/items/[id]` | `US-004`, `US-005` | Đã có trên `main` |
| `M-05` | [m05-notifications.svg](./m05-notifications.svg) | Trung tâm thông báo | Renter / Owner / Admin | `/notifications` | `US-006` | Đã có trên `main` |
| `M-06` | [m06-deposits.svg](./m06-deposits.svg) | Tiền cọc & sổ cái cọc | Renter / Owner | `/deposits` | `US-009` | Đã có trên `main` |
| `M-07` | [m07-renter-bookings.svg](./m07-renter-bookings.svg) | Đơn thuê của tôi | Renter | `/bookings` | `US-005`, `US-008`, `US-010` | Đã có trên `main` |
| `M-08` | [m08-handover-report.svg](./m08-handover-report.svg) | Biên bản giao nhận đồ | Renter / Owner / Admin | `/bookings/[id]/handover` | `US-010`, `US-011` | Đã có trên `main` |
| `M-09` | [m09-create-item.svg](./m09-create-item.svg) | Đăng tin cho thuê thiết bị | Owner | `/items/new` | `US-002` | Đã có trên `main` |
| `M-10` | [m10-owner-items.svg](./m10-owner-items.svg) | Thiết bị của tôi | Owner | `/my-items` | `US-002`, `US-003` | Đã có trên `main` |
| `M-11` | [m11-owner-requests.svg](./m11-owner-requests.svg) | Yêu cầu thuê | Owner | `/requests` | `US-007`, `US-008`, `US-011` | Đã có trên `main` |
| `M-12` | [m12-admin-disputes.svg](./m12-admin-disputes.svg) | Hàng đợi khiếu nại | Admin | `/disputes` | `US-012` | Đã có trên `main` |
| `M-13` | [m13-admin-dispute-detail.svg](./m13-admin-dispute-detail.svg) | Đối chiếu biên bản khiếu nại | Admin | `/disputes/[id]` | `US-012` | Đã có trên `main` |
| `M-14` | [m14-admin-users.svg](./m14-admin-users.svg) | Quản lý người dùng | Admin | `/admin/users` | `US-013` (`E3-F4-T1`) | Đã gộp trên `main` (có route tổng quan `/admin`) |
| `M-15` | [m15-admin-items.svg](./m15-admin-items.svg) | Quản lý tin đăng | Admin | `/admin/items` | `US-013` (`E3-F4-T2`) | Đã gộp trên `main` |
| `M-16` | [m16-admin-audit-logs.svg](./m16-admin-audit-logs.svg) | Nhật ký kiểm toán | Admin | `/admin/audit-logs` | `US-013` (`E3-F4-T3`) | Đã gộp trên `main` |
| `M-17` | [`screen-flow.svg`](./screen-flow.svg) *(nét đứt)* | Khiếu nại của Renter *(Coming soon)* | Renter | `/claims` *(chưa mở)* | `US-012` | Mục giữ chỗ `AppShell` — không tương tác |
| `M-18` | [`screen-flow.svg`](./screen-flow.svg) *(nét đứt)* | Danh mục & Checklist *(Coming soon)* | Admin | `/admin/categories` *(chưa mở)* | `GL-105` *(ngoài WBS 98 task)* | Mục giữ chỗ `AppShell` — không tương tác |

*(Ngoài 16 màn hình nghiệp vụ trên, `src/app/` còn màn hình tổng quan `/admin`, trang chặn quyền `/forbidden` (403, #279), và 3 màn hình trạng thái hệ thống dùng chung: `not-found.tsx` (404), `error.tsx` và `loading.tsx`. Chi tiết bảng đối chiếu v1 ↔ v2 xem [e4-f6-t6-wireframe-screen-audit.md](../../planning/e4-f6-t6-wireframe-screen-audit.md).)*

## 3. Gợi ý điền mục 5 (`Prototype / Wireframe`) trong Checklist IT3180

- **Số lượng thiết kế:** `16` wireframe màn hình (`M-01..M-16`, cộng `1` sơ đồ luồng `screen-flow.svg`; kèm `2` điểm đến giữ chỗ `Coming soon`).
- **Evidence path:** `docs/design/wireframes/README.md`, `docs/design/wireframes/screen-flow.svg`, `docs/design/wireframes/m01-home.svg` .. `m16-admin-audit-logs.svg`, `docs/planning/sprints/e0-f3-storefront.md`.
