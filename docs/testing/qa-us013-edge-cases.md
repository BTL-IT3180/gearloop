# Ghi nhận Trường hợp Đặc biệt & Kiểm toán US-013 (#172)

- **Ngày cập nhật:** 14/12/2026 (đối chiếu code thực tế trên `main` @ `15d8051`)
- **Trạng thái triển khai thực tế:** Các màn hình và API quản trị (`src/app/(app)/admin/`, `/api/admin/users/*`, `/api/admin/items/*`) **chưa được triển khai** trong repo hiện tại (`src/components/layout/nav-items.ts` để các liên kết `/admin/users`, `/admin/categories`, `/admin/audit-logs` ở trạng thái chưa bật `enabled`). Hiện chỉ mới có nhánh quản trị khiếu nại `/disputes` (`US-012` phần xem xét).

## 1. Các thành phần nền của US-013 đã tồn tại & đã kiểm thử trong repo

- **Trường trạng thái tài khoản (`User.isActive`) & chặn đăng nhập:** Tài khoản bị khóa (`isActive = false`) bị từ chối đăng nhập với `ERR-USR-011` (`src/features/auth/credentials.ts`, `src/features/auth/session-token.ts`), đã kiểm thử tại `src/features/auth/locked-account.test.ts` và `e2e/auth-account.spec.ts`.
- **Trạng thái tin vi phạm (`ItemStatus.SUSPENDED`):** Tin ở trạng thái `SUSPENDED` bị ẩn khỏi tìm kiếm/chi tiết công khai (`ERR-USR-004`, kiểm thử tại `tests/public-item-repository.test.ts`, `tests/public-item-service.test.ts`, `tests/items-api-route.test.ts`) và Owner bị chặn chỉnh sửa/mở lại (`403`, kiểm thử tại `tests/item-management.test.ts` AC-003-08).
- **Chống xóa vật lý & Vết kiểm toán append-only:** `AuditLog` có trigger DB chặn `UPDATE`/`DELETE`; FK `ON DELETE RESTRICT` chặn xóa user có lịch sử `AuditLog`/`DepositLedger`/`DamageClaim`/`Notification` (kiểm thử tại `tests/schema-integrity.test.ts`).
- **Thông báo & mã lỗi B3/B4:** `NTF-012`, `NTF-013` đã hợp lệ trong `Notification` và `src/lib/notifications.ts`; các mã `ERR-USR-011`, `ERR-USR-020`, `ERR-USR-023`, `ERR-USR-024` đã được mở khóa trong `src/lib/error-catalog.ts`.

## 2. Trường hợp biên cần áp dụng khi triển khai API/UI US-013

- **Khóa tài khoản đang có Booking hoạt động (Q9 đã chốt 30/11/2026):** Áp dụng phương án A — chặn khóa user khi còn booking ở trạng thái `DEPOSIT_HELD`, `APPROVED`, `PICKED_UP` hoặc `RETURN_PENDING` và trả `ERR-USR-024`; giữ nguyên lịch sử giao dịch trong DB.
- **Ẩn tin đang có Booking hoạt động (BR-013-04 / AC-013-07):** Chặn ẩn tin khi còn booking đang chạy với `ERR-USR-020`.
- **Lý do bắt buộc (Q10 đã chốt 30/11/2026):** Mọi thao tác khóa/mở khóa hoặc ẩn/bỏ ẩn của Admin phải có lý do tối thiểu 10 ký tự sau trim (`ERR-USR-023`) và ghi `AuditLog` append-only (`actorId`, `action`, `entity`, `entityId`, `detail`, `createdAt`).
