# Báo cáo QA chéo & Regression US-013 — Quản trị người dùng & tin đăng

- **Mã công việc:** E3-F5-T3 (#172)
- **Cặp thực hiện:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`)
- **Ngày đối chiếu:** 14/12/2026 trên nhánh `main` (`15d8051`)

## 1. Kết quả rà soát đối chiếu mã nguồn thực tế

| Hạng mục kiểm tra | Kỳ vọng theo US-013 | Thực tế trong `src/` & `prisma/` | Trạng thái |
| :--- | :--- | :--- | :--- |
| Khóa/Mở khóa User (Admin API & UI) | `AC-013-01`, `AC-013-02`, `AC-013-06` (`ERR-USR-024`, `NTF-012`, `AuditLog`) | Chưa có route `/admin/users` hay `/api/admin/users/*` | **Chưa triển khai** |
| Ẩn/Bỏ ẩn Item (Admin API & UI) | `AC-013-03`, `AC-013-04`, `AC-013-07` (`ERR-USR-020`, `NTF-013`, `AuditLog`) | Chưa có API `/api/admin/items/*` hoặc giao diện quản trị tin | **Chưa triển khai** |
| Từ chối đăng nhập user `isActive = false` | `AC-013-01` (`ERR-USR-011`) | Đã có tại `src/features/auth/credentials.ts`, `session-token.ts` | **Đạt (`locked-account.test.ts`, `e2e/auth-account.spec.ts`)** |
| Ẩn tin `SUSPENDED` khỏi tìm kiếm & chặn Owner mở lại | `AC-013-03`, `AC-003-08`, `AC-004-05` | Đã có tại `item.service.ts` (`403`) và `public-item-repository.ts` (`ACTIVE` only) | **Đạt (`item-management.test.ts`, `public-item-service.test.ts`)** |
| Cấm xóa cứng & `AuditLog` append-only | `AC-013-05`, `BR-013-03` | Trigger DB chặn UPDATE/DELETE `AuditLog`; FK `RESTRICT` chặn xóa User có dữ liệu | **Đạt (`tests/schema-integrity.test.ts`)** |
| Phân quyền RBAC Admin | `AC-013-08` (`ERR-USR-008`) | Guard `requireRole(..., "ADMIN")` đã sẵn sàng; `/disputes` trả `notFound()` cho non-ADMIN | **Đạt tầng hạ tầng (`rbac.test.ts`, `claim-review.test.ts`)** |

## 2. Kết luận QA chéo

- Bộ kiểm thử hồi quy nền (401 case Vitest + 29 case Playwright trên CI run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807)) bảo đảm các ràng buộc bảo vệ dữ liệu của US-013 (chặn user khóa đăng nhập, ẩn tin `SUSPENDED`, không xóa cứng, audit log append-only) hoạt động đúng.
- Phần giao diện và endpoint thao tác trực tiếp của Admin cho US-013 chưa có trong bản phát hành hiện tại và được tách rõ thành `GAP-S3-02` trong [bug-log-sprint-3.md](./bug-log-sprint-3.md) và [regression-checklist-s3.md](./regression-checklist-s3.md).

---

## 3. Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> **Nguyên tắc bảo toàn lịch sử:** Các mục §1–§2 phía trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`, CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807)) và được giữ nguyên. Nhận định "Chưa triển khai" ở §1–§2 đúng tại `15d8051` (14/12/2026 21:55 UTC+7), trước khi hai PR quản trị/tranh chấp được gộp vào `main`.

1. **Liên kết hồ sơ đã viết mã sau mốc `15d8051`:**
   - **`US-013` — PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253)** (`feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)`, SHA `48a6254`, 14/12/2026 22:40 UTC+7, `#165–#166`): đã triển khai đầy đủ `/admin/users`, `/admin/items`, `/admin/audit-logs`, `/api/admin/{users,items,audit-logs}/*` kèm `tests/admin-user-{moderation,routes,validation}.test.ts`, `tests/admin-item-{moderation,and-audit-routes}.test.ts`, `e2e/admin-user-lock.spec.ts`, `e2e/admin-item-moderation.spec.ts` (CI Run [#49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992) PASS).
   - **`US-012` — PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249)** (`feat(disputes): hoàn thiện US-012 (#161–164) (#249)`, SHA `b328f68`, 14/12/2026 23:50 UTC+7, tag `v1.0.0`): đã triển khai mở và phân xử khiếu nại liên quan trực tiếp đến luồng kiểm toán/trạng thái tranh chấp trong quản trị.
   - **Cập nhật v2:** PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`, guard role HTTP 403 trên `/admin/*` và `/disputes`, `e2e/route-guard.spec.ts`) và PR [#346](https://github.com/BTL-IT3180/gearloop/pull/346) (`#280`, đồng bộ ma trận Q9 & khóa tương tranh kiểm duyệt, `tests/moderation-concurrency.test.ts`, `tests/moderation-policy-and-sync.test.ts`).
2. **Phân biệt rõ *đã viết mã* với *đã nghiệm thu*:**
   - **Đã viết mã (`Implemented`):** Toàn bộ 8 AC của `US-013` (`AC-013-01..08`, kèm `BR-013-05` đã khôi phục trong Phụ lục C.1) đã có mã nguồn và kiểm thử tự động vượt qua CI (`#49340117992` ở `v1.0.0`, `#50473408809` ở v2).
   - **Chưa nghiệm thu cuối (`Pending Verification`):** Do báo cáo QA chéo gốc tại §1–§2 lập trước `#253`, kết quả kiểm thử tự động trên CI **chưa thay thế** kiểm tra chéo độc lập của cặp khác trên bản dựng thực tế; `US-013` cần hoàn tất vòng xác nhận vai trò Admin tại `E4-F13` (`#326`, `#328`) và `E4-F14` trước khi đóng dấu nghiệm thu cuối v2.
   - Chuỗi truy vết đầy đủ: [`../planning/e4-f6-t4-traceability-reconciliation.md`](../planning/e4-f6-t4-traceability-reconciliation.md).
