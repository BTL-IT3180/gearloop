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

---

## 3. Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> **Nguyên tắc bảo toàn lịch sử:** Các mục §1–§2 phía trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`) và được giữ nguyên. Mục này bổ sung hồ sơ triển khai sau mốc `15d8051` và phân biệt rõ **đã viết mã** với **đã nghiệm thu**:

1. **Liên kết hồ sơ triển khai `US-013` và `US-012`:**
   - **`US-013` — PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253)** (`feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)`, SHA `48a6254`, `#165–#166`): đã bật các mục điều hướng `/admin/users`, `/admin/items`, `/admin/audit-logs` trong `nav-items.ts` (riêng `/admin/categories` giữ chỗ `Coming soon` theo wireframe `M-18`) và triển khai API/service quản trị kèm kiểm tra lý do Q10 (`ERR-USR-023`), khóa/mở user, ẩn/bỏ ẩn tin và `AuditLog` append-only.
   - **`US-012` — PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249)** (`feat(disputes): hoàn thiện US-012 (#161–164) (#249)`, SHA `b328f68`, tag `v1.0.0`): hoàn thiện nhánh quản trị tranh chấp `/disputes` + `POST /api/admin/claims/[id]/resolve` (liên đới trường hợp biên khiếu nại `OPEN`/`UNDER_REVIEW` của Q9).
   - **Gia cố trường hợp biên Q9/Q10 ở v2:** Tài liệu ma trận Q9/Q10 [`../planning/e4-f2-t2-lock-hide-dispute-matrix.md`](../planning/e4-f2-t2-lock-hide-dispute-matrix.md) (PR [#344](https://github.com/BTL-IT3180/gearloop/pull/344), `#278`) và triển khai đồng bộ tại PR [#346](https://github.com/BTL-IT3180/gearloop/pull/346) (`#280`, mở rộng tập chặn khóa user sang `RETURNED` chưa quyết toán/còn claim, khóa tương tranh kiểm duyệt, `tests/moderation-policy-and-sync.test.ts`, `tests/moderation-concurrency.test.ts`) cùng PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`, guard HTTP 403 trên `/admin/*`).
   - **Khôi phục `BR-013-05`:** Quy tắc phát thông báo quản trị `NTF-012`/`NTF-013` đã được khôi phục đầy đủ trong [`../user-stories/gearloop_user_story_specs.md`](../user-stories/gearloop_user_story_specs.md) Phụ lục C.1.
2. **Phân biệt rõ *đã viết mã* với *đã nghiệm thu*:**
   - **Đã viết mã (`Implemented`):** Các trường hợp biên nêu ở §2 đã được hiện thực trong mã nguồn và kiểm thử tự động vượt qua CI (`#49340117992` ở `v1.0.0`, `#50473408809` ở v2).
   - **Chưa nghiệm thu cuối (`Pending Verification`):** Cần người kiểm tra độc lập chạy xác minh trực tiếp các trường hợp biên Q9/Q10 ở vai trò Admin trong vòng `E4-F13` (`#326`, `#328`) & `E4-F14` trước khi đóng dấu nghiệm thu v2.
   - Chuỗi truy vết đầy đủ: [`../planning/e4-f6-t4-traceability-reconciliation.md`](../planning/e4-f6-t4-traceability-reconciliation.md).
