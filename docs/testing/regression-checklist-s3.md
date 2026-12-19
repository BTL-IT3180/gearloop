# Bảng kiểm Hồi quy Toàn hệ thống (Regression Sprint 3)

- **Mã công việc:** E3-F5-T3 (#172)
- **Cặp thực hiện:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`) phối hợp Pair P4
- **Đối chiếu thực thi:** CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) trên `main` (`15d8051`, ngày 14/12/2026)

| Phân hệ | Kịch bản kiểm thử hồi quy | Mã lỗi / Hành vi kỳ vọng | Bằng chứng code & test thực tế | Kết quả |
| :--- | :--- | :--- | :--- | :--- |
| Auth & RBAC (`US-001`) | Sai thông tin đăng nhập, tài khoản khóa, thu hồi JWT khi logout, chặn trái vai ở API/service và trang `/disputes` | `ERR-USR-010`, `ERR-USR-011`, `ERR-SYS-003`, `ERR-USR-008` / `notFound()` trên `/disputes` | `src/features/auth/*.test.ts`, `src/lib/rbac.test.ts`, `tests/api-contract.test.ts`, `tests/claim-review.test.ts`, `e2e/auth*.spec.ts`, `e2e/session-expiry.spec.ts`, `e2e/role-navigation.spec.ts` | **Đạt (CI PASS)** |
| Tìm kiếm (`E1-F4` / `US-004`) | Lọc thiết bị trống theo ngày `from`–`to`, từ chối ngày sai, ẩn tin `ARCHIVED`/`SUSPENDED` và tin của Owner bị khóa | `ERR-USR-002`, `ERR-USR-003`, `ERR-USR-004` | `tests/item-search-validation.test.ts`, `tests/items-api-route.test.ts`, `tests/public-item-*.test.ts`, `tests/public-listing-page.test.ts`, `e2e/app-shell.spec.ts` | **Đạt (CI PASS)** |
| Quản lý tin (`E1-F2/F3`) | Tạo/sửa tin, sửa giá không hồi tố booking, chặn ẩn tin đang có booking hoạt động, chặn Owner tự mở lại tin `SUSPENDED` | `ERR-USR-006`, `ERR-USR-014`, `ERR-USR-020`, `403` | `tests/items-create.test.ts`, `tests/item-management.test.ts`, `e2e/items.spec.ts` | **Đạt (CI PASS)** |
| Đặt lịch & Duyệt/Hủy (`E2-F1/F3/F4/F5`) | Đặt trùng khung ngày đã chiếm `BOOKED`, race condition đồng thời, duyệt/từ chối/hủy trước `PICKED_UP` ghi `RELEASE`, Owner hủy cấp voucher 10% + strike (`ADR-009`/`ADR-010`), auto-release 48h | `ERR-USR-001`, `ERR-USR-007`, `ERR-USR-009`, `ERR-SYS-002`, `RELEASE` trên `DepositLedger` | `tests/bookings-validation.test.ts`, `tests/bookings-integration.test.ts`, `tests/bookings-lifecycle.test.ts`, `tests/deposit-*.test.ts`, `tests/schema-integrity.test.ts`, `e2e/renter-booking-journey.spec.ts`, `e2e/booking-status-controls.spec.ts` | **Đạt (CI PASS)** |
| Nhận/Trả (`E3-F1/F2`) | Nhận đồ trước khi `APPROVED` (`ERR-USR-016`), trả đồ trước khi `PICKED_UP` (`ERR-USR-017`), thiếu mục/ảnh/ghi chú `NOT_OK` (`ERR-USR-013`), ảnh sai định dạng/thiếu `capturedAt` | `ERR-USR-016`, `ERR-USR-017`, `ERR-USR-013`, `ERR-USR-005` | `tests/condition-report-validation.test.ts`, `tests/upload-service.test.ts`, `tests/handover-lifecycle.test.ts`, `tests/handover-routes.test.ts`, `e2e/handover-pickup-return.spec.ts` | **Đạt (CI PASS)** |
| Khiếu nại (`E3-F3` / `US-012`) | Admin xem hàng đợi `/disputes`, đối chiếu 2 biên bản, chuyển `OPEN -> UNDER_REVIEW`; chặn nhả cọc 48h khi đã có claim | `UNDER_REVIEW`, giữ nguyên `DepositLedger` `HOLD`, non-ADMIN bị chặn | `tests/claim-review.test.ts`, `tests/deposit-history.test.ts`, `tests/schema-integrity.test.ts` | **Đạt phần Review (`resolve` chưa triển khai)** |
| Quản trị (`E3-F4` / `US-013`) | Khóa/mở khóa tài khoản và ẩn/bỏ ẩn tin bởi Admin qua API/UI `/admin/*` | `ERR-USR-011`, `ERR-USR-020`, `ERR-USR-024`, `AuditLog` | Chưa có route `/admin/users`, `/api/admin/users/*`, `/api/admin/items/*` trong `src/` | **Chưa triển khai (nền DB/auth đã có)** |

---

## Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> Bảng trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`) và được giữ nguyên. Ngay sau mốc `15d8051`, hai phân hệ cuối bảng đã được **viết mã** và chạy xanh CI (`#49340117992` ở `v1.0.0`, `#50473408809` ở v2):
> - **Khiếu nại (`US-012`):** PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249) (`feat(disputes): hoàn thiện US-012 (#161–164) (#249)`, `b328f68`) và các bản vá v2 (`#349`, `#358`, `#359`).
> - **Quản trị (`US-013`):** PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253) (`feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)`, `48a6254`) và các bản vá v2 (`#346`, `#349`).
> - **Phân biệt trạng thái:** Cả hai phân hệ **đã viết mã và qua CI tự động**, **chưa nghiệm thu cuối v2** — chờ hoàn tất vòng kiểm tra chéo 4 vai trò tại `E4-F13` (`#323–#330`) & `E4-F14`. Chi tiết truy vết: [`../planning/e4-f6-t4-traceability-reconciliation.md`](../planning/e4-f6-t4-traceability-reconciliation.md).
