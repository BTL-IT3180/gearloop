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
