# Báo cáo Thực thi Kiểm thử (Test Execution Report) — GearLoop

- **Ngày lập:** 14/12/2026
- **Người thực hiện:** Vũ Đức Hiếu (`DucHieu111`, Pair P3 / Pod D QA)
- **Nhánh / Commit đối chiếu:** `main` @ `15d80514b8ca8b88f8dc48f1129b1ec5ba80f000`
- **Bằng chứng CI chính thức:** GitHub Actions Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) (`2026-12-14T14:55:54Z` → `14:59:57Z`)

---

## 1. Tóm tắt kết quả thực thi trên `main` (`15d8051`)

| Hạng mục kiểm tra | Môi trường | Trạng thái | Thời gian (CI) | Ghi chú |
| --- | --- | --- | --- | --- |
| ESLint (`npm run lint`) | Ubuntu 24.04 · Node 20 | **PASS** | 4s | Job `unit` step 7 |
| Prisma Migrate & Seed (`migrate deploy` + `db:seed`) | PostgreSQL 16 (`gearloop_test`) | **PASS** | 2s | Job `unit` step 8 |
| Next.js Production Build (`npm run build`) | Ubuntu 24.04 · Node 20 | **PASS** | 35s | Job `unit` step 9 |
| TypeScript Check (`npm run typecheck`) | Ubuntu 24.04 · Node 20 | **PASS** | 8s | Job `unit` step 10 |
| Bộ kiểm thử Vitest (`npm test` — 31 tệp, 401 case) | Node 20 + PostgreSQL 16 | **PASS** | 29s | Job `unit` step 11 (`conclusion: success`) |
| Bộ kiểm thử Playwright E2E (`npm run test:e2e` — 11 tệp, 29 case) | Chromium + Next.js + PostgreSQL 16 | **PASS** | 2m 22s | Job `e2e` step 9 (`conclusion: success`) |
| Cổng tổng hợp (`verify`) | GitHub Actions | **PASS** | 3s | Job `verify` (`conclusion: success`) |

> **Ghi chú trung thực về môi trường cục bộ:** Trên máy trạm Windows tại thời điểm kiểm tra (`14/12/2026`), `node`/`npm`, `node_modules`, Docker và PostgreSQL chưa được cài đặt nên không chạy trực tiếp `vitest run` trên máy local. Số liệu thực thi được xác nhận từ CI run `#49315019807` chạy trên đúng commit `15d8051` của `main`, kết hợp kiểm kê tĩnh toàn bộ 42 tệp kiểm thử trong `src/`, `tests/` và `e2e/`.

---

## 2. Kết quả theo phân hệ & User Story

| Nhóm / User Story | Bộ test tương ứng | Số case | Trạng thái trên CI (`15d8051`) | Phạm vi chưa có / ghi chú thực tế |
| --- | --- | ---: | --- | --- |
| Hạ tầng, Error Catalog, DB Test Boundary, UI | `api-contract.test.ts` (37), `app-shell.test.ts` (3), `skeleton-and-error-pages.test.ts` (4), `ui-primitives.test.ts` (5), `test-database.test.ts` (11), `smoke.test.ts` (5), `seed.test.ts` (5), `schema-integrity.test.ts` (77) | 147 | **PASS** | Bao phủ 19 model, CHECK/trigger bất biến lịch/cọc/voucher/audit/notification |
| **US-001** (Đăng nhập & RBAC) | `credentials.test.ts` (6), `locked-account.test.ts` (2), `session-token.test.ts` (2), `rbac.test.ts` (9) + E2E (`auth.spec.ts`, `auth-account.spec.ts`, `session-expiry.spec.ts`, `role-navigation.spec.ts`, `app-shell.spec.ts`) | 19 Vitest + E2E | **PASS** | Đủ 6/6 AC (`AC-001-01..06`) |
| **US-002** (Đăng tin cho thuê) | `items-create.test.ts` (13) + `e2e/items.spec.ts` | 13 Vitest + E2E | **PASS** | Đủ 8/8 AC (`AC-002-01..08`) |
| **US-003** (Quản lý tin đã đăng) | `item-management.test.ts` (15) + `e2e/items.spec.ts` | 15 Vitest + E2E | **PASS** | Đủ 8/8 AC (`AC-003-01..08`, test `SUSPENDED` dùng fixture) |
| **US-004** (Tìm & xem tin công khai) | `item-search-validation.test.ts` (43), `items-api-route.test.ts` (17), `public-item-repository.test.ts` (25), `public-item-service.test.ts` (14), `public-listing-page.test.ts` (19) | 118 | **PASS** | Đạt `AC-004-01..07`; riêng `PickupPoint` trong `AC-004-04` chưa có model trong schema |
| **US-005** (Đặt thuê theo khung ngày) | `bookings-validation.test.ts` (15), `bookings-integration.test.ts` (9), `bookings-route.test.ts` (12) + `e2e/renter-booking-journey.spec.ts` | 36 Vitest + E2E | **PASS** | Đạt `AC-005-01..08`; `AC-005-09` (`EXPIRED` 24h) loại bỏ theo **Q3**; `AC-005-10` (`PickupPoint`) chưa có model |
| **US-006** (Thông báo yêu cầu thuê) | `notifications.test.ts` (14) + `e2e/notifications.spec.ts` | 14 Vitest + E2E | **PASS** | Đủ `AC-006-01..03` (12 mã B3, loại bỏ `NTF-004` theo Q3) |
| **US-007 & US-008** (Duyệt/Từ chối/Hủy booking) | `bookings-lifecycle.test.ts` (9) + `e2e/booking-status-controls.spec.ts` | 9 Vitest + E2E | **PASS** | Đạt `AC-007-01..03, 05..07` & `AC-008-01..07` (kể cả ADR-009 `RELEASE` và ADR-010 voucher/refund policy); `AC-007-04` bỏ theo Q3 |
| **US-009** (Giữ & xử lý cọc trung gian) | `deposit-ledger.test.ts` (3), `deposit-history.test.ts` (6), `bookings-lifecycle.test.ts`, `schema-integrity.test.ts` | 9 Vitest (+ tích hợp) | **PASS** | Đạt giữ HOLD, auto-RELEASE 48h, RELEASE khi từ chối/hủy; chưa có handler `resolve` tạo `DEDUCT` từ API |
| **US-010 & US-011** (Nhận & Trả thiết bị) | `condition-report-validation.test.ts` (7), `upload-service.test.ts` (2), `handover-lifecycle.test.ts` (6), `handover-routes.test.ts` (4) + `e2e/handover-pickup-return.spec.ts` | 19 Vitest + E2E | **PASS** | Đủ `AC-010-01..06` & `AC-011-01..06` |
| **US-012** (Phân xử tranh chấp) | `claim-review.test.ts` (2) | 2 | **PASS (một phần)** | Đạt `AC-012-01` (hàng đợi + `OPEN -> UNDER_REVIEW` + đối chiếu 2 biên bản) và `AC-012-07` (test giữ cọc khi có claim trong `deposit-history.test.ts`); **chưa triển khai** `POST /api/admin/claims/:id/resolve` (`AC-012-02..06, 08`) và API mở claim |
| **US-013** (Quản trị người dùng & tin đăng) | `locked-account.test.ts`, `item-management.test.ts` (AC-003-08), `schema-integrity.test.ts` | — (gián tiếp) | **Chưa triển khai API/UI** | Chỉ có trường `User.isActive`, `Item.status`, trigger `AuditLog`; **chưa có** `/admin/users`, `/api/admin/users/*`, `/api/admin/items/*` (`AC-013-01..08`) |

---

## 3. Kết luận & Khuyến nghị

1. Toàn bộ code hiện hữu trên nhánh `main` (`15d8051`) vượt qua 100% cổng kiểm tra tự động của CI (`lint`, `typecheck`, `build`, 401 case Vitest, 29 case Playwright E2E).
2. Luồng cốt lõi E2E (`US-001` → `US-011`, gồm xác thực, đăng/tìm tin, đặt cọc, duyệt/từ chối/hủy + voucher/refund policy, nhận/trả đồ kèm ảnh/timestamp, và tự động nhả cọc sau 48h) đã có kiểm thử tự động đầy đủ.
3. Hai phần còn thiếu so với đặc tả gốc (`US-012` settlement API `resolve` và `US-013` moderation API/UI, cùng `PickupPoint`) được ghi nhận minh bạch tại [bug-log-sprint-3.md](./bug-log-sprint-3.md) và [Phụ lục C — Traceability Matrix](../user-stories/gearloop_user_story_specs.md#phụ-lục-c--truy-vết-story--rule--ac).
