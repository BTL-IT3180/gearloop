# Báo cáo Thực thi Kiểm thử (Test Execution Report) — GearLoop

- **Ngày chuẩn hóa gần nhất:** 18/12/2026 (`E4-F7-T3 #304`, parent `E4-F7 #263`)
- **Người lập bản gốc (mốc lịch sử `15d8051`):** Vũ Đức Hiếu (`DucHieu111`, Pair P3 / Pod D QA)
- **Nguyên tắc báo cáo:** Tách bạch tuyệt đối từng phạm vi số liệu (kiểm kê tĩnh trong mã nguồn, kết quả từng lần chạy CI theo từng job, số liệu lịch sử, và số liệu chỉ mới do người đánh giá báo cáo chưa kiểm chứng trực tiếp từ log). **Không cộng gộp hoặc trộn phạm vi** giữa các con số `502`, `451`, `42`, `401/29` và `39`.

---

## 1. Tách bạch phạm vi các nguồn số liệu kiểm thử

| Phạm vi / Nguồn số liệu | Mốc / Lần chạy đối chiếu | Số liệu gốc | Phân loại nguồn & mức độ kiểm chứng | Quy tắc không trộn phạm vi |
| --- | --- | --- | --- | --- |
| **Kiểm kê tĩnh trong mã nguồn** | Hồ sơ rà soát `E4-F7` | **`502`** ca khai báo trong mã nguồn | **Số liệu do người đánh giá báo cáo** (đếm tĩnh khai báo trong mã nguồn; không phải số ca thực thi của một job CI đơn lẻ) | Không gộp hoặc đánh đồng `502` với `451`, `42`, `401/29` hay `39` |
| **CI Run `#49340117992` — Job `unit` (Vitest)** | [GitHub Actions Run #49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992) (`main` @ `b328f68`, đối chiếu tại [`bao-cao-306.md`](../planning/bao-cao-306.md)) | **`39`** tệp · **`451`** ca Vitest | Kết quả thực thi CI của job `unit` (chỉ tính bộ Vitest, không gồm Playwright) | Tách riêng khỏi `502` (khai báo mã nguồn), khỏi `42` (Playwright cùng run) và khỏi `401` (mốc lịch sử `15d8051`) |
| **CI Run `#49340117992` — Job `e2e` (Playwright)** | [GitHub Actions Run #49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992) (`main` @ `b328f68`) | **`14`** tệp kịch bản · **`42`** ca Playwright | Kết quả thực thi CI của job `e2e` trên Chromium (không gộp với Vitest) | Tách riêng khỏi `451` (Vitest), khỏi `29` (mốc lịch sử `15d8051`) và khỏi `39` (trích dẫn trình duyệt chưa kiểm chứng log) |
| **Số liệu lịch sử `401 / 29`** | [GitHub Actions Run #49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) (`main` @ `15d80514b8ca8b88f8dc48f1129b1ec5ba80f000`, `2026-12-14T14:55:54Z` → `14:59:57Z`) | **`31`** tệp / **`401`** ca Vitest · **`11`** tệp / **`29`** ca Playwright | Bằng chứng lịch sử từ CI run `#49315019807` (xem Phụ lục Mục 5) | Chỉ dùng làm mốc lịch sử `15d8051`; **không** trộn với `451`/`42` (run `#49340117992`), `502` hay `39` |
| **Trích dẫn `39` ca trên trình duyệt đạt** | Báo cáo đánh giá ngoài / nhận xét rà soát | **`39`** ca trên trình duyệt được trích dẫn là đạt | **Mới do người đánh giá báo cáo — chưa kiểm chứng được trực tiếp từ log CI** của kho mã nguồn | **Tách tuyệt đối** khỏi mốc lịch sử `401/29` và khỏi `42` ca Playwright ở run `#49340117992` (lưu ý `e2e-release` có `testIgnore` `session-expiry.spec.ts` khi đặt `PLAYWRIGHT_BASE_URL`, không tự suy đoán số ca nếu chưa có log trực tiếp) |

> **Ghi chú trung thực về môi trường cục bộ:** Trên máy trạm Windows không có sẵn Node.js, Docker và PostgreSQL nên các số liệu thực thi phải lấy từ log GitHub Actions thực tế. Mọi con số chưa đọc trực tiếp được từ log CI đều được gắn nhãn rõ ràng là *do người đánh giá báo cáo* hoặc để trống chờ điền sau khi Actions hoàn tất.

---

## 2. Công bố bằng chứng kiểm thử phiên bản v2 (chờ chốt sau khi Actions chạy xong)

> Điền chính xác từ GitHub Actions sau khi PR/nhánh phát hành v2 hoàn tất toàn bộ các job (`unit`, `e2e`, `e2e-release`, `verify`). Không tự ước lượng hoặc sao chép số liệu từ lần chạy cũ.

### 2.1 Thông tin phiên bản & môi trường v2

| Trường công bố | Giá trị thực tế (v2) |
| --- | --- |
| **Mã phiên bản (Commit SHA v2)** | `[Cần điền SHA đầy đủ sau khi merge/tag v2]` |
| **Nhánh / PR / Tag đối chiếu** | `[Cần điền tên nhánh / số PR / tag v2]` |
| **Môi trường CI runner** | `ubuntu-24.04` · Node.js `20` · PostgreSQL `16` (`gearloop_test`) |
| **Ảnh Docker phát hành (`e2e-release` Image ID)** | `[Cần điền từ Job Summary của job e2e-release]` |
| **Trình duyệt E2E** | Chromium (Playwright) — `[Cần điền phiên bản từ log CI]` |
| **Thời điểm chạy CI (UTC)** | `[Cần điền từ GitHub Actions]` |

### 2.2 Tổng số ca và liên kết tới từng lần chạy CI (v2)

| Job CI | Phạm vi kiểm tra | Số tệp | Tổng số ca | Trạng thái | Liên kết lần chạy CI (GitHub Actions) | Ghi chú |
| --- | --- | ---: | ---: | --- | --- | --- |
| `unit` | `lint`, `migrate deploy` + `db:seed`, `build`, `typecheck`, `npm test` (Vitest) | `[Điền]` | `[Điền]` | `[PASS/FAIL]` | `[Điền URL run/job unit]` | Bao gồm `tests/public-item-repository.test.ts` (25 ca, fail-fast khi thiếu/sai DB) |
| `e2e` | `npm run test:e2e` (Playwright Chromium trên `next dev`) | `[Điền]` | `[Điền]` | `[PASS/FAIL]` | `[Điền URL run/job e2e]` | Chạy toàn bộ spec trong `e2e/` |
| `e2e-release` | `npm run test:e2e` (Playwright Chromium trên ảnh Docker phát hành, `PLAYWRIGHT_BASE_URL`) | `[Điền]` | `[Điền]` | `[PASS/FAIL]` | `[Điền URL run/job e2e-release]` | Bỏ qua `session-expiry.spec.ts` theo cấu hình `playwright.config.ts` |
| `verify` | Cổng tổng hợp bắt buộc `unit`, `e2e`, `e2e-release` đều `success` | — | — | `[PASS/FAIL]` | `[Điền URL run/job verify]` | Đối chiếu trạng thái hợp lệ cuối cùng |

---

## 3. Bảng chuẩn 4 chỉ số cho từng lần chạy Chromium (Playwright E2E)

> **Trạng thái chính sách ngưỡng phát hành:** Ngưỡng phát hành *"không có ca chỉ đạt sau khi chạy lại"* (`0% retry-pass` / không chấp nhận ca chỉ xanh sau retry) hiện **mới là đề xuất**, **chưa phải quy định đã được phê duyệt và áp dụng chính thức**. Bảng dưới đây dùng để thu thập dữ liệu định lượng nhất quán cho từng lần chạy Chromium trước khi nhóm chốt quy định.

Định nghĩa 4 chỉ số bắt buộc cho mỗi lần chạy Chromium:
1. **Số ca lỗi ở lượt đầu** (*first-attempt failures*): số ca thất bại ngay ở lần thử đầu tiên (`attempt #1`), bao gồm cả ca sau đó đạt khi chạy lại (*flaky*) và ca thất bại hẳn.
2. **Số lượt chạy lại** (*retries*): tổng số lần Playwright thực hiện retry trong lần chạy (theo cấu hình `retries: process.env.CI ? 1 : 0` trong `playwright.config.ts`).
3. **Số ca bị bỏ qua** (*skipped*): số ca mang trạng thái `skipped` trong báo cáo Playwright của lần chạy đó.
4. **Tỷ lệ ca chỉ đạt sau khi chạy lại** (*retry-pass rate*): `(số ca lỗi ở lượt đầu nhưng đạt sau khi chạy lại) / (tổng số ca thực thi) × 100%`.

| Lần chạy CI & Job | Commit SHA | Tổng số ca thực thi | (1) Số ca lỗi ở lượt đầu | (2) Số lượt chạy lại | (3) Số ca bị bỏ qua | (4) Tỷ lệ ca chỉ đạt sau khi chạy lại (*retry-pass*) | Người điều tra | Kết quả chạy lại từ đầu (*clean re-run*) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `[Điền link CI — job e2e]` | `[Điền SHA]` | `[Điền]` | `[Điền]` | `[Điền]` | `[Điền]` | `[Điền %]` | `[Điền tên]` | `[Điền link & kết quả PASS/FAIL]` |
| `[Điền link CI — job e2e-release]` | `[Điền SHA]` | `[Điền]` | `[Điền]` | `[Điền]` | `[Điền]` | `[Điền %]` | `[Điền tên]` | `[Điền link & kết quả PASS/FAIL]` |

---

## 4. Cơ chế chặn cấu hình cơ sở dữ liệu kiểm thử không an toàn (E4-F7-T3 #304)

- Trước `#304`, bộ kiểm thử kho tin công khai [`tests/public-item-repository.test.ts`](../../tests/public-item-repository.test.ts) (25 ca) dùng `describe.skip` khi thiếu `DATABASE_URL` hoặc khi URL không khớp `gearloop_test`, dẫn đến nguy cơ âm thầm bỏ qua 25 ca mà vẫn trả về xanh.
- Từ `#304`, suite trên gọi trực tiếp `requireTestDatabaseUrl()` trong [`tests/helpers/test-database.ts`](../../tests/helpers/test-database.ts) ngay đầu `beforeAll` (thống nhất với toàn bộ các suite tích hợp DB khác trong `tests/`):
  - **Fail-fast** và ném lỗi rõ ràng (kèm hướng dẫn cấu hình `.env.test` / `DATABASE_URL`, không lộ thông tin xác thực) nếu thiếu/trống `DATABASE_URL`, URL không hợp lệ, giao thức không phải `postgres:`/`postgresql:`, host không nằm trong `localhost`/`127.0.0.1`, hoặc tên database không đúng `/gearloop_test`.
  - Không ảnh hưởng tới việc chạy riêng các unit test thuần không cần cơ sở dữ liệu (ví dụ `npm test -- tests/test-database.test.ts`, `npm test -- tests/api-contract.test.ts`).

---

## 5. Phụ lục lịch sử — Kết quả thực thi trên `main` @ `15d8051` (CI Run `#49315019807`, mốc `401 / 29`)

> **Lưu ý phạm vi:** Toàn bộ bảng trong mục này là ảnh chụp lịch sử tại commit `15d80514b8ca8b88f8dc48f1129b1ec5ba80f000` (ngày `14/12/2026`, CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807), `2026-12-14T14:55:54Z` → `14:59:57Z`). Không trộn số liệu `401/29` này với mốc `49340117992` (`39` tệp / `451` ca Vitest và `14` tệp / `42` ca Playwright), với `502` ca khai báo mã nguồn, hay với trích dẫn `39` ca trình duyệt.

### 5.1 Tóm tắt các cổng CI tại mốc lịch sử `15d8051`

| Hạng mục kiểm tra | Môi trường | Trạng thái | Thời gian (CI) | Ghi chú |
| --- | --- | --- | --- | --- |
| ESLint (`npm run lint`) | Ubuntu 24.04 · Node 20 | **PASS** | 4s | Job `unit` step 7 |
| Prisma Migrate & Seed (`migrate deploy` + `db:seed`) | PostgreSQL 16 (`gearloop_test`) | **PASS** | 2s | Job `unit` step 8 |
| Next.js Production Build (`npm run build`) | Ubuntu 24.04 · Node 20 | **PASS** | 35s | Job `unit` step 9 |
| TypeScript Check (`npm run typecheck`) | Ubuntu 24.04 · Node 20 | **PASS** | 8s | Job `unit` step 10 |
| Bộ kiểm thử Vitest (`npm test` — 31 tệp, 401 ca) | Node 20 + PostgreSQL 16 | **PASS** | 29s | Job `unit` step 11 (`conclusion: success`) |
| Bộ kiểm thử Playwright E2E (`npm run test:e2e` — 11 tệp, 29 ca) | Chromium + Next.js + PostgreSQL 16 | **PASS** | 2m 22s | Job `e2e` step 9 (`conclusion: success`) |
| Cổng tổng hợp (`verify`) | GitHub Actions | **PASS** | 3s | Job `verify` (`conclusion: success`) |

### 5.2 Phân bổ theo phân hệ & User Story tại mốc lịch sử `15d8051`

| Nhóm / User Story | Bộ test tương ứng (mốc `15d8051`) | Số ca | Trạng thái trên CI (`15d8051`) | Phạm vi chưa có / ghi chú tại thời điểm `15d8051` |
| --- | --- | ---: | --- | --- |
| Hạ tầng, Error Catalog, DB Test Boundary, UI | `api-contract.test.ts` (37), `app-shell.test.ts` (3), `skeleton-and-error-pages.test.ts` (4), `ui-primitives.test.ts` (5), `test-database.test.ts` (11), `smoke.test.ts` (5), `seed.test.ts` (5), `schema-integrity.test.ts` (77) | 147 | **PASS** | Bao phủ 19 model, CHECK/trigger bất biến lịch/cọc/voucher/audit/notification |
| **US-001** (Đăng nhập & RBAC) | `credentials.test.ts` (6), `locked-account.test.ts` (2), `session-token.test.ts` (2), `rbac.test.ts` (9) + E2E (`auth.spec.ts`, `auth-account.spec.ts`, `session-expiry.spec.ts`, `role-navigation.spec.ts`, `app-shell.spec.ts`) | 19 Vitest + E2E | **PASS** | Đủ 6/6 AC (`AC-001-01..06`) |
| **US-002** (Đăng tin cho thuê) | `items-create.test.ts` (13) + `e2e/items.spec.ts` | 13 Vitest + E2E | **PASS** | Đủ 8/8 AC (`AC-002-01..08`) |
| **US-003** (Quản lý tin đã đăng) | `item-management.test.ts` (15) + `e2e/items.spec.ts` | 15 Vitest + E2E | **PASS** | Đủ 8/8 AC (`AC-003-01..08`, test `SUSPENDED` dùng fixture) |
| **US-004** (Tìm & xem tin công khai) | `item-search-validation.test.ts` (43), `items-api-route.test.ts` (17), `public-item-repository.test.ts` (25), `public-item-service.test.ts` (14), `public-listing-page.test.ts` (19) | 118 | **PASS** | Đạt `AC-004-01..07`; riêng `PickupPoint` trong `AC-004-04` chưa có model trong schema |
| **US-005** (Đặt thuê theo khung ngày) | `bookings-validation.test.ts` (15), `bookings-integration.test.ts` (9), `bookings-route.test.ts` (12) + `e2e/renter-booking-journey.spec.ts` | 36 Vitest + E2E | **PASS** | Đạt `AC-005-01..08`; `AC-005-09` (`EXPIRED` 24h) loại bỏ theo **Q3**; `AC-005-10` (`PickupPoint`) chưa có model |
| **US-006** (Thông báo yêu cầu thuê) | `notifications.test.ts` (14) + `e2e/notifications.spec.ts` | 14 Vitest + E2E | **PASS** | Đủ `AC-006-01..03` (12 mã B3, loại bỏ `NTF-004` theo Q3) |
| **US-007 & US-008** (Duyệt/Từ chối/Hủy booking) | `bookings-lifecycle.test.ts` (9) + `e2e/booking-status-controls.spec.ts` | 9 Vitest + E2E | **PASS** | Đạt `AC-007-01..03, 05..07` & `AC-008-01..07` (kể cả ADR-009 `RELEASE` và ADR-010 voucher/refund policy); `AC-007-04` bỏ theo Q3 |
| **US-009** (Giữ & xử lý cọc trung gian) | `deposit-ledger.test.ts` (3), `deposit-history.test.ts` (6), `bookings-lifecycle.test.ts`, `schema-integrity.test.ts` | 9 Vitest (+ tích hợp) | **PASS** | Đạt giữ HOLD, auto-RELEASE 48h, RELEASE khi từ chối/hủy; tại `15d8051` chưa có handler `resolve` tạo `DEDUCT` từ API |
| **US-010 & US-011** (Nhận & Trả thiết bị) | `condition-report-validation.test.ts` (7), `upload-service.test.ts` (2), `handover-lifecycle.test.ts` (6), `handover-routes.test.ts` (4) + `e2e/handover-pickup-return.spec.ts` | 19 Vitest + E2E | **PASS** | Đủ `AC-010-01..06` & `AC-011-01..06` |
| **US-012** (Phân xử tranh chấp) | `claim-review.test.ts` (2) | 2 | **PASS (một phần tại `15d8051`)** | Tại `15d8051` mới có `AC-012-01` và `AC-012-07`; phần mở/giải quyết claim bổ sung ở các PR sau mốc `15d8051` |
| **US-013** (Quản trị người dùng & tin đăng) | `locked-account.test.ts`, `item-management.test.ts` (AC-003-08), `schema-integrity.test.ts` | — (gián tiếp) | **Chưa triển khai API/UI tại `15d8051`** | Các API/UI quản trị người dùng & tin đăng được triển khai ở các PR sau mốc `15d8051` |

### 5.3 Tham chiếu hồ sơ liên quan

- Nhật ký lỗi Sprint 3: [`bug-log-sprint-3.md`](./bug-log-sprint-3.md)
- Ma trận truy vết yêu cầu: [`gearloop_user_story_specs.md`](../user-stories/gearloop_user_story_specs.md)
- Chiến lược kiểm thử: [`test-strategy.md`](./test-strategy.md)
