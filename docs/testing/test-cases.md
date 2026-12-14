# GearLoop — Danh mục test case hiện có

Mục đích: Kiểm kê nguyên trạng các bộ test trong repo (mục đích, số case, phạm vi, cách chạy) và đối chiếu kết quả chạy kiểm thử mới nhất trên nhánh `main` (`15d8051`).
Nguồn: các file `*.test.ts` trong `src/` và `tests/`, các file `*.spec.ts` trong `e2e/`, [test-strategy.md](./test-strategy.md), `.github/workflows/ci.yml`, `package.json`, và kết quả GitHub Actions CI run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807).

## 1. Tổng quan

Số case kiểm kê tĩnh ngày **14/12/2026** trên nhánh `main` (`15d8051`): mỗi `it(...)`/`test(...)` tính 1 case, mỗi `it.each([...])` tính bằng số phần tử đầu vào (mỗi phần tử sinh 1 case).

| File | Số case | Cần database | Chạy bằng | Phạm vi ngắn |
| --- | ---: | --- | --- | --- |
| `src/features/auth/credentials.test.ts` | 6 | Có (`gearloop_test`) | Vitest | Credentials, role từ DB, input sai (US-001) |
| `src/features/auth/locked-account.test.ts` | 2 | Có (`gearloop_test`) | Vitest | Tài khoản bị khóa nhận `ERR-USR-011` sau khi xác thực mật khẩu (US-001 / US-013) |
| `src/features/auth/session-token.test.ts` | 2 | Có (`gearloop_test`) | Vitest | Thu hồi JWT khi đăng xuất, giữ phiên song song (US-001) |
| `src/lib/rbac.test.ts` | 9 | Không | Vitest | `requireRole` + `requireOwnership` theo 3 vai (US-001) |
| `tests/api-contract.test.ts` | 37 | Không | Vitest | Error catalog B4, schema validation, response envelope + guard |
| `tests/app-shell.test.ts` | 3 | Không | Vitest | Ánh xạ menu cho RENTER/OWNER/ADMIN (E0-F3) |
| `tests/bookings-integration.test.ts` | 9 | Có (`gearloop_test`, schema rời) | Vitest | Tạo booking, chống đặt chồng, self-booking, snapshot, race condition (US-005) |
| `tests/bookings-lifecycle.test.ts` | 9 | Có (`gearloop_test`, schema rời) | Vitest | Duyệt/từ chối/hủy trước pickup, hoàn cọc `RELEASE`, cảnh báo 48h, voucher & strike (US-007, US-008, US-009) |
| `tests/bookings-route.test.ts` | 12 | Không (mock service) | Vitest | Route `GET/POST /api/bookings` và ánh xạ mã lỗi sang HTTP status |
| `tests/bookings-validation.test.ts` | 15 | Không | Vitest | `parseCreateBookingInput`, đếm ngày thuê, `resolveBookingPricing` (US-005) |
| `tests/claim-review.test.ts` | 2 | Có (`gearloop_test`) | Vitest | Hàng đợi khiếu nại, đối chiếu biên bản, `OPEN -> UNDER_REVIEW`, RBAC ADMIN (US-012) |
| `tests/condition-report-validation.test.ts` | 7 | Không | Vitest | Validation biên bản tình trạng, magic bytes JPG/PNG, `capturedAt`, max 10 ảnh (US-010, US-011) |
| `tests/deposit-history.test.ts` | 6 | Có (`gearloop_test`) | Vitest | Lịch sử cọc theo vai trò, auto-`RELEASE` tại mốc 48h, chặn khi có claim (US-009) |
| `tests/deposit-ledger.test.ts` | 3 | Có (`gearloop_test`) | Vitest | Sổ cái cọc append-only: `DEPOSIT_HELD`, `DEDUCT`, `RELEASE`, `VOID`, chống vượt số dư (US-009) |
| `tests/handover-lifecycle.test.ts` | 6 | Có (`gearloop_test`, schema rời) | Vitest | Luồng nhận/trả đồ, `ERR-USR-013/016/017/008`, `NOT_OK`, `returnedAt`, 48h auto-release, race pickup (US-010, US-011) |
| `tests/handover-routes.test.ts` | 4 | Không (mock service) | Vitest | Route `/api/bookings/[id]/handover`, `pickup`, `return` và `/api/uploads/condition-photos` |
| `tests/item-management.test.ts` | 15 | Không (mock repository) | Vitest | Quản lý tin đã đăng: xem tin của tôi, sửa giá không hồi tố, ẩn/mở lại, chặn tin `SUSPENDED` (US-003) |
| `tests/item-search-validation.test.ts` | 43 | Không | Vitest | Validation tìm kiếm: từ khóa, danh mục, ngày lọc UTC, sắp xếp, phân trang, id (US-004) |
| `tests/items-api-route.test.ts` | 17 | Không (mock service) | Vitest | Route `GET /api/items` và `/api/items/[id]` (US-004) |
| `tests/items-create.test.ts` | 13 | Không (mock repository) | Vitest | Validation và API `GET/POST /api/items` tạo tin (US-002) |
| `tests/notifications.test.ts` | 14 | Không (mock repository) | Vitest | Catalog B3 (12 mã hợp lệ, chặn `NTF-004`), dựng nội dung động, API đọc/đánh dấu đã đọc (US-006) |
| `tests/public-item-repository.test.ts` | 25 | Không (mock Prisma) | Vitest | Query tìm kiếm/lọc ngày bận/chi tiết tin công khai (US-004) |
| `tests/public-item-service.test.ts` | 14 | Không (mock repository) | Vitest | Service tìm kiếm, sắp xếp giá, kết quả rỗng, chi tiết tin, ẩn tin vi phạm (US-004) |
| `tests/public-listing-page.test.ts` | 19 | Không (mock service) | Vitest | Server component `/items`: bộ lọc URL, lỗi ngày, trạng thái rỗng (US-004) |
| `tests/schema-integrity.test.ts` | 77 | Có (`gearloop_test`, schema rời) | Vitest | Bất biến PostgreSQL: lịch, sổ cọc, booking/voucher snapshot, `returnedAt`, audit, user FK, tier, checklist, `Notification` |
| `tests/seed.test.ts` | 5 | Có (`gearloop_test`, schema rời) | Vitest | Script `src/db/seed.ts`: reseed, guard dữ liệu, rollback |
| `tests/skeleton-and-error-pages.test.ts` | 4 | Không | Vitest | Export skeleton, loading, 404 và error boundary (E0-F3) |
| `tests/smoke.test.ts` | 5 | Có (`gearloop_test`) | Vitest | Smoke schema + seed (GL-107, GL-109) |
| `tests/test-database.test.ts` | 11 | Không | Vitest | Guard `.env.test` và giới hạn URL DB test local |
| `tests/ui-primitives.test.ts` | 5 | Không | Vitest | Render primitive Button, Input, Select, EmptyState (E0-F3) |
| `tests/upload-service.test.ts` | 2 | Không | Vitest | `saveConditionPhoto` / `readConditionPhoto`: RBAC, khóa user, chặn path traversal (US-010) |
| **Tổng Vitest** | **401** | — | Vitest | **31 tệp test** (`npm test` = `vitest run`) |
| `e2e/*.spec.ts` (`app-shell`, `auth`, `auth-account`, `booking-status-controls`, `handover-pickup-return`, `items`, `notifications`, `renter-booking-journey`, `role-navigation`, `session-expiry`, `smoke`) | **29** | Có (`gearloop_test` đã migrate + seed) | Playwright Chromium | **11 tệp E2E**: trang chủ, AppShell, auth/session/khóa tài khoản, đăng/tìm tin, đặt/duyệt/hủy booking, nhận/trả đồ, thông báo (`npm run test:e2e`) |

*(Lưu ý: các con số 103, 109, 128 và 176 trước đây là kết quả lịch sử ở các sprint trước.)*

## 2. Kết quả thực thi mới nhất trên `main` (`15d8051`)

- **Xác minh trên GitHub Actions CI:** Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) ngày `2026-12-14` (`14:55:54Z–14:59:57Z`) trên commit `15d8051` (Ubuntu 24.04, Node 20, PostgreSQL 16):
  - Job `unit`: `npm run lint` ✅ · `prisma migrate deploy` + `npm run db:seed` ✅ · `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` (`vitest run`) ✅ (`conclusion: success`).
  - Job `e2e`: `prisma migrate deploy` + `npm run db:seed` ✅ · `npm run test:e2e` (Playwright Chromium) ✅ (`conclusion: success`).
  - Job `verify`: ✅ (`conclusion: success`).
- **Ghi chú trung thực về môi trường cục bộ:** Trên máy trạm Windows kiểm tra ngày `14/12/2026`, `node`/`npm`, `node_modules`, Docker và PostgreSQL chưa được cài đặt nên không thể chạy `npm test` cục bộ để thu stdout từng file test; kết quả chạy tự động lấy trực tiếp từ CI run `#49315019807` trên đúng commit `15d8051` của nhánh `main`, kết hợp kiểm kê tĩnh toàn bộ 31 file Vitest (401 case) và 11 file Playwright (29 case).
- **Khoảng trống phạm vi đã xác nhận:**
  - `US-012` hiện mới có hàng đợi và đối chiếu biên bản (`OPEN -> UNDER_REVIEW` trong `tests/claim-review.test.ts`), chưa có route/service/test cho thao tác phân xử trừ/hoàn cọc (`POST /api/admin/claims/:id/resolve`) và tạo claim từ UI.
  - `US-013` hiện mới có nền DB/auth/item (`locked-account.test.ts`, `item-management.test.ts` AC-003-08, `schema-integrity.test.ts`), chưa có API/UI quản trị khóa/mở khóa user và ẩn/bỏ ẩn tin đăng.

## 3. Cách chạy từng suite

| Suite | Lệnh | Ghi chú |
| --- | --- | --- |
| Toàn bộ unit/DB | `npm test` (`vitest run`) | Tự nạp `.env.test`; URL phải trỏ local `gearloop_test` đã `migrate deploy` + `db:seed` |
| Một file cụ thể | `npm test -- tests/<tên-file>.test.ts` | Ví dụ `tests/bookings-lifecycle.test.ts`, `tests/handover-lifecycle.test.ts` |
| E2E | `npm run test:e2e` | Cần DB local đã migrate + seed và `npx playwright install chromium` |
| Kiểm tra tĩnh | `npm run lint && npm run typecheck && npm run build` | Khớp cấu hình CI tại `.github/workflows/ci.yml` |
