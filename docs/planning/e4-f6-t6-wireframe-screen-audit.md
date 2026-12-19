# GearLoop #301 (`E4-F6-T6`) · Đối chiếu Wireframe (`M-01` → `M-18`) với Màn hình & Đường dẫn Thực tế

- **Issue:** [#301](https://github.com/BTL-IT3180/gearloop/issues/301) (`E4-F6-T6 · Đối chiếu wireframe với màn hình theo vai trò`)
- **Mốc đối chiếu:**
  - **v1:** `release/v1.0.0` (`b328f68`)
  - **v2:** `main` tại `385ca31` (ngày 19/12/2026)
- **Nguồn đối chiếu:** `docs/design/wireframes/m01-home.svg` .. `m16-admin-audit-logs.svg`, `screen-flow.svg`, cây trang thực tế trong `src/app/` và bộ E2E Playwright.

## 1. Bảng đối chiếu tổng thể (`M-01` → `M-18` và màn hình hệ thống)

| Mã | Wireframe | Đường dẫn Next.js thật | Vai trò | Hành vi thực tế v1 (`b328f68`) | Kết quả v2 đã xác minh (`385ca31`) | Phân loại chênh lệch |
| --- | --- | --- | --- | --- | --- | --- |
| `M-01` | `m01-home.svg` | `/` (`src/app/(app)/page.tsx`) | Guest / Tất cả | Trang chủ storefront + thanh tìm kiếm nhanh | Khớp wireframe; đăng xuất tải lại navbar đúng phiên (`#343`) | Khớp |
| `M-02` | `m02-login.svg` | `/login` (`src/app/(auth)/login/page.tsx`) | Guest | Đăng nhập Auth.js Credentials, báo `ERR-USR-010` chung | Khớp wireframe; phiên 8h kiểm tra `isActive` + revocation (`#279`) | Khớp |
| `M-03` | `m03-items-search.svg` | `/items` (`src/app/(app)/items/page.tsx`) | Guest / Tất cả | Lọc danh mục/từ khóa/ngày ở bộ nhớ ứng dụng | Chuyển sang lọc SQL + phân trang ổn định (`#292` / `#366`), sửa xóa bộ lọc production (`#348`) | Khớp |
| `M-04` | `m04-item-detail-booking.svg` | `/items/[id]` (`src/app/(app)/items/[id]/page.tsx`) | Guest / Renter | Chi tiết tin, ảnh, bảng giá, form đặt thuê; chưa có `PickupPoint` | Hiển thị thêm trường `Tình trạng` riêng (`#288` / `#364`), tách lỗi đặt ngày (`#293` / `#345`); `PickupPoint` theo dõi triển khai ở `#289` (`#371`) | **Theo dõi triển khai** (`#289` điểm nhận đồ) |
| `M-05` | `m05-notifications.svg` | `/notifications` (`src/app/(app)/notifications/page.tsx`) | Renter / Owner / Admin | Danh sách thông báo in-app B3 + đánh dấu đã đọc | Liên kết trực tiếp yêu cầu chờ duyệt và hiển thị lý do `NTF-011` (`#294` / `#347`, `#286` / `#359`) | Khớp |
| `M-06` | `m06-deposits.svg` | `/deposits` (`src/app/(app)/deposits/page.tsx`) | Renter / Owner | Sổ cái `DepositLedger` với `DEPOSIT_HELD`/`RELEASE`/`DEDUCT`; wireframe cũ ghi nhầm `VOID (Hủy giữ cọc)` | Tự động tất toán cọc đúng hạn 48h (`#284` / `#350`); đã sửa wireframe `m06-deposits.svg` thống nhất sang **`RELEASE (Nhả cọc)`** theo ADR-009 | **Đã sửa thiết kế** (`VOID` → `RELEASE` trên `m06`) |
| `M-07` | `m07-renter-bookings.svg` | `/bookings` (`src/app/(app)/bookings/page.tsx`) | Renter | Danh sách đơn thuê + hủy đơn (`RELEASE`); v1 chưa có ô nhập lý do hủy; không có thẻ voucher riêng trên cùng ô hủy | Đã thêm ô nhập lý do hủy tùy chọn (`#295` / `#365`), tách biệt với phần hiển thị voucher bồi hoàn; chính sách hủy muộn/admin hủy theo dõi ở `#295` (`#370`), ví voucher ở `#315–#316` | **Theo dõi triển khai** (`#295` / `#315–#316`) |
| `M-08` | `m08-handover-report.svg` | `/bookings/[id]/handover` (`src/app/(app)/bookings/[id]/handover/page.tsx`) | Renter / Owner / Admin | Biên bản `PICKUP`/`RETURN` + form mở khiếu nại | Ảnh riêng tư xác thực quyền (`#281` / `#337`), biên bản bất biến (`#283` / `#353`), mở khiếu nại `0 < amount <= deposit` + hiển thị lý do mở & lý do phân xử (`#285` / `#358`, `#286` / `#359`); OTC theo dõi ở `#290` | **Theo dõi triển khai** (`#290` OTC) |
| `M-09` | `m09-create-item.svg` | `/items/new` (`src/app/(app)/items/new/page.tsx`) | Owner | Form đăng tin mới | Bắt buộc trường `Tình trạng` riêng và 1–10 URL ảnh hợp lệ (`#288` / `#364`) | Khớp |
| `M-10` | `m10-owner-items.svg` | `/my-items` (`src/app/(app)/my-items/page.tsx`) | Owner | Chỉ có nút `Ẩn tin` / `Hiện lại`, **chưa có nút/form chỉnh sửa tin & lịch bảo trì** | Trên `main` tại `385ca31` có thêm khóa lưu trữ an toàn (`#287` / `#352`) và hiển thị `Tình trạng`, **chưa vẽ thêm nút giả trên wireframe**; chức năng chỉnh sửa tin & lịch bảo trì đang theo dõi triển khai ở `#291` (PR `#372`) | **Theo dõi triển khai** (`#291` / PR `#372`) |
| `M-11` | `m11-owner-requests.svg` | `/requests` (`src/app/(app)/requests/page.tsx`) | Owner | Duyệt/từ chối/hủy đơn (ghi `RELEASE`); wireframe cũ ghi `Từ chối (VOID)` | Đã sửa `m11-owner-requests.svg` sang **`Từ chối (RELEASE)`** theo ADR-009; guard quyết định đặt đồ cập nhật ở `#294` / `#347` | **Đã sửa thiết kế** (`VOID` → `RELEASE` trên `m11`) |
| `M-12` | `m12-admin-disputes.svg` | `/disputes` (`src/app/(app)/disputes/page.tsx`) | Admin | Hàng đợi khiếu nại `OPEN`/`UNDER_REVIEW` | Chặn role sai trả 403 (`#279` / `#349`); bổ sung mục **Lịch sử khiếu nại đã giải quyết** hiển thị đủ lý do mở & lý do phân xử (`#286` / `#359`) | Khớp |
| `M-13` | `m13-admin-dispute-detail.svg` | `/disputes/[id]` (`src/app/(app)/disputes/[id]/page.tsx`) | Admin | Đối chiếu 2 biên bản + form phân xử theo `%` | Đổi sang nhập **số nguyên VND** (`0 <= amount <= deposit`), bắt buộc lý do ≥ 10 ký tự (`ERR-USR-023`), hiển thị lý do mở & lý do phân xử (`#286` / `#359`) | **Ghi nhận cập nhật thiết kế** (form phân xử từ `%` sang số nguyên VND) |
| `M-14` | `m14-admin-users.svg` | `/admin/users` (`src/app/(app)/admin/users/page.tsx`) | Admin | Khóa/mở khóa tài khoản (README cũ ghi nhánh chưa gộp) | Đã gộp trên `main`, đồng bộ khóa giao dịch Q9 (`#280` / `#346`) và guard 403 (`#279` / `#349`); đã cập nhật `wireframes/README.md` | **Đã sửa thiết kế** (cập nhật trạng thái đã gộp) |
| `M-15` | `m15-admin-items.svg` | `/admin/items` (`src/app/(app)/admin/items/page.tsx`) | Admin | Ẩn/khôi phục tin đăng (README cũ ghi nhánh chưa gộp) | Đã gộp trên `main`, đồng bộ Q9 (`#280` / `#346`) và guard 403 (`#279` / `#349`); đã cập nhật `wireframes/README.md` | **Đã sửa thiết kế** (cập nhật trạng thái đã gộp) |
| `M-16` | `m16-admin-audit-logs.svg` | `/admin/audit-logs` (`src/app/(app)/admin/audit-logs/page.tsx`) | Admin | Xem nhật ký kiểm toán append-only (README cũ ghi nhánh chưa gộp) | Đã gộp trên `main`, guard 403 (`#279` / `#349`); nút xuất CSV theo dõi riêng ở `E4-F12` (`#320–#322`) | **Đã sửa thiết kế** (trạng thái đã gộp) |
| `M-17` | `screen-flow.svg` *(nét đứt)* | `/claims` *(chưa mở)* | Renter | Giữ chỗ **"Coming soon"**, không tương tác | Giữ nguyên **"Coming soon"**, không có route `src/app/(app)/claims/page.tsx`, không cho tương tác | Giữ nguyên theo quy định |
| `M-18` | `screen-flow.svg` *(nét đứt)* | `/admin/categories` *(chưa mở)* | Admin | Giữ chỗ **"Coming soon"**, không tương tác | Giữ nguyên **"Coming soon"**, không có route `src/app/(app)/admin/categories/page.tsx`, không cho tương tác | Giữ nguyên theo quy định |
| Hệ thống | — | `/admin`, `/forbidden`, `not-found`, `error`, `loading` | Theo vai trò | Có `not-found`, `error`, `loading` | Bổ sung `/admin` (cổng quản trị) và `/forbidden` (HTTP 403, `#279` / `#349`) | Đã ghi nhận trong `wireframes/README.md` |

## 2. Xử lý các điểm nhất quán yêu cầu ở `#301`

1. **Thống nhất `RELEASE` trên `M-06`, `M-07`, `M-11`:** Theo ADR-009, mọi thao tác từ chối/hủy trước khi nhận đồ đều ghi bút toán `RELEASE` (nhả cọc), không dùng `VOID`. Đã sửa trực tiếp nhãn `VOID` → `RELEASE` trên `m06-deposits.svg` và `m11-owner-requests.svg`.
2. **Tách lý do hủy khỏi thẻ phiếu ưu đãi (`M-07`):** Ô lý do hủy (tùy chọn) nằm trong khu vực thao tác hủy lượt thuê (`RenterBookingList.tsx`, `#365`), tách riêng khỏi trạng thái cọc (`RELEASE`) và thông tin voucher bồi hoàn.
3. **Biểu mẫu khiếu nại (`M-08`, `M-13`):** `M-08` ràng buộc `0 < amount <= deposit` và hiển thị lý do mở + lý do phân xử; `M-13` dùng số nguyên VND và lý do phân xử tối thiểu 10 ký tự (`ERR-USR-023`).
4. **Tính năng chỉnh sửa trên `M-10`:** Wireframe `m10-owner-items.svg` giữ đúng hiện trạng v1 (`Ẩn tin`/`Hiện lại`), không vẽ nút giả; phần chỉnh sửa tin & lịch bảo trì được theo dõi minh bạch ở `#291` (PR `#372`).
5. **Trạng thái đã gộp (`M-14`–`M-16`) và `Coming soon` (`M-17`, `M-18`):** Đã cập nhật `docs/design/wireframes/README.md` phản ánh `M-14..M-16` đã gộp trên `main`, đồng thời giữ `M-17` (`/claims`) và `M-18` (`/admin/categories`) ở trạng thái `Coming soon` không tương tác.

## 3. Kiểm tra chéo độc lập

- **Người lập đối chiếu:** `@Duc140610` (hỗ trợ cặp P2 `@bv09`, `@Smo1brainer`).
- **Người kiểm tra độc lập:** Nhờ `@bv09` / `@Smo1brainer` (hoặc `@DucHieu111`) rà soát lại bảng đối chiếu trên và đính kèm ảnh chụp thực tế theo 4 vai trò (Guest, Renter, Owner, Admin) tại issue `#301` (cùng vòng E4-F13) để chốt DoD.
