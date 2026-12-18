# GearLoop — Chiến lược kiểm thử & regression

Mục đích: Chiến lược kiểm thử và regression của GearLoop; bảng kiểm kê chi tiết từng suite hiện có nằm ở [test-cases.md](./test-cases.md).

Triết lý mirror từ template: **bộ test bảo vệ tính năng đã có**, chạy lại sau
mỗi story mới để code mới không làm vỡ luồng cũ. Mỗi tầng kiểm thử chứng minh
một phạm vi khác nhau: test API/route có thể mock xác thực hoặc service để cô
lập hợp đồng; test tích hợp kiểm tra PostgreSQL thật; E2E dùng Chromium và HTTP
thật khi cần chứng minh toàn luồng. Một response 409 được mock chỉ chứng minh
giao diện xử lý lỗi đó, không chứng minh request đã tới PostgreSQL hay dữ liệu
được lưu.

## 1. Phạm vi hiện tại (S1)

`tests/api-contract.test.ts` — Task 5 (#64), không cần DB:

- Catalog B4 và guard không phát mã pending; template 005 cần nhãn trường.
- Schema login và ngày UTC: sai kiểu/thiếu trường, ngày không tồn tại, năm nhuận,
  khoảng đảo ngược, thuê cùng ngày; email trim, password/input gốc không đổi.
- Gọi withApi bằng Request/Response thật, không mock: success envelope,
  AppError/status/code, JSON/input sai bị từ chối trước thao tác tiếp theo,
  fallback 500 không trả thông tin nội bộ; ZodError nội bộ vẫn trả 500.
- Guard cho phép đúng role, từ chối thiếu phiên/sai role. Đây là kiểm thử
  handler boundary, chưa phải E2E qua HTTP server hay tính năng auth đầy đủ.
  Các test route khác có thể mock xác thực/service; cần xem setup của từng test,
  không suy rộng cấu hình của suite này cho toàn bộ dự án.

Chạy riêng: `npm test -- tests/api-contract.test.ts`. Bộ test DB hiện có vẫn
chạy regression theo hướng dẫn bên dưới; không thay DB bằng mock.

`tests/smoke.test.ts` — nền móng:

- Seed tạo đúng số lượng users/categories/items + bcrypt hash (không plaintext).
- Mỗi item có đủ tier, cọc, ảnh gốc, 60 ngày lịch.
- `@@unique([itemId, date])` chặn INSERT dòng lịch trùng, chưa chứng minh chống
  hai booking UPDATE cùng dòng lịch.
- Phạm vi đối chứng: cùng ngày khác item vẫn hợp lệ (ràng buộc đúng phạm vi).

`tests/schema-integrity.test.ts` tạo schema riêng với tên ngẫu nhiên trong
`gearloop_test` local, chạy `migrate deploy`, tự tạo fixture, sau cùng xóa đúng
schema đó. Không đọc/sửa fixture seed của smoke test và không reset DB dùng chung.
User DB test cần quyền tạo/xóa schema. Bộ test kiểm tra lịch đúng item/khoảng ngày,
kind/bookingId, tiền dương, eventKey, cọc duy nhất, VOID, append-only, snapshot
và hai lần RELEASE đồng thời (cùng khóa hoặc khác khóa). Đây là test DB,
không phải kiểm thử API hay state machine service chưa triển khai.

Follow-up bổ sung test điều phối snapshot cũ khi gắn lịch/rút khoảng ngày ở
READ COMMITTED và REPEATABLE READ; CHECK tiền/ngày; audit append-only;
tier liền kề/chồng/mở và tương tranh; tiền snapshot bất biến; returnedAt cố định;
snapshot checklist không bị sửa theo template và từ chối checklist khác category.

Review bổ sung: test ledger/tier dùng barrier giữ writer thứ nhất sau INSERT,
quan sát `pg_blocking_pids()` cho đến khi writer thứ hai bị chính writer đó chặn,
rồi mới commit. Không dùng kết quả Promise.allSettled đơn thuần để chứng minh lock.
Raw SQL assert SQLSTATE 23514/23505/40001; FK user assert 23503. Prisma 6.19 trả
lỗi CHECK từ model API trong UnknownRequestError, nên assert SQLSTATE 23514
trong lỗi connector; unique/serialization từ model API assert P2002/P2034.

`tests/seed.test.ts` chạy script seed thật trên schema riêng: seed/reseed mẫu,
audit-only, booking có ngày BOOKED nhưng chưa có ledger, ledger đã ghi, và nạp
mẫu lỗi giữa chừng. Kiểm tra exit code và dữ liệu trước/sau, không mock DB.

`e2e/` — kiểm tra luồng trình duyệt với Playwright Chromium và PostgreSQL đã
migrate/seed:

- `smoke.spec.ts`: mở trang chủ và xác nhận heading hiển thị.
- `auth.spec.ts`: thông tin đăng nhập sai dùng ERR-USR-010 chung; đăng nhập
  đúng role từ DB và đăng xuất xóa session.
- `renter-booking-journey.spec.ts`: test 390px/1440px chặn POST bằng response
  409 giả lập chỉ xác nhận trạng thái chờ/lỗi trên giao diện. Test
  `@real-booking` không chặn request: Chromium gửi form thật tới
  `POST /api/bookings`, rồi tải lại `/bookings`, trang thiết bị và `/deposits`
  để xác nhận booking, khung lịch đã bị chiếm và giao dịch `Giữ cọc` trong
  PostgreSQL.
- Chạy local bằng `npx playwright install chromium` (một lần), sau đó
  `DATABASE_URL="postgres://gearloop:gearloop@localhost:55433/gearloop_test" npm run test:e2e`.

Để chạy riêng luồng đặt chỗ thật tại local mà không để lại dữ liệu nghiệp vụ,
chạy `node_modules/tsx/dist/cli.mjs scripts/run-renter-booking-e2e.ts` với
`DATABASE_URL` trỏ tới PostgreSQL local `gearloop_test` (có thể đặt trong
`.env.test`). Runner tạo schema ngẫu nhiên, migrate + seed schema đó, chạy test
trên trình duyệt rồi xóa đúng schema vừa tạo. Nó từ chối URL không phải DB test
local. CI dùng PostgreSQL riêng cho job E2E và hủy DB cùng job.

`src/features/auth/credentials.test.ts` kiểm tra xác thực credentials bằng
PostgreSQL đã seed: mật khẩu/role hợp lệ, mật khẩu sai, user không tồn tại,
input sai và role client giả mạo.

## 2. Kế hoạch mở rộng theo sprint

Test plan chi tiết theo từng AC/BR của Sprint 1 (US-001→US-004): [test-plan-sprint-1.md](./test-plan-sprint-1.md) (v0 — ánh xạ AC/BR → test case dự kiến, mức test, trạng thái).

| Sprint | Thêm test |
| --- | --- |
| S2 | Luồng booking: tạo → lịch flip BOOKED → ledger DEPOSIT_HELD; hủy → VOID; chồng ngày → 409 |
| S3 | Claim: chỉ mở khi NOT_OK; award > deposit → 400; resolve → ledger DEDUCT |
| S4 | Regression pool: mọi bug beta P0/P1 được kèm 1 test tái hiện |
| S5 | Test case trắng/đen hộp cho môn học (white-box: createBooking, resolveClaim) |

## 3. Quy ước

- **Chạy tuần tự** (`vitest run`, không parallel suite) vì dùng chung 1 database.
- Mỗi file test **tự seed lại trạng thái cần thiết** — không phụ thuộc thứ tự file.
- Database test riêng (`gearloop_test`) — không đụng DB dev.
- Test phải deterministic: không sleep ngẫu nhiên, không phụ thuộc thứ tự fetch.
- Bug không có test tái hiện = bug chưa sửa xong (áp dụng từ S3).

## 4. Cách chạy nhanh

```bash
docker compose up -d db
DATABASE_URL="postgres://gearloop:gearloop@localhost:55433/gearloop_test" npm run db:deploy
DATABASE_URL="postgres://gearloop:gearloop@localhost:55433/gearloop_test" npm run db:seed
DATABASE_URL="postgres://gearloop:gearloop@localhost:55433/gearloop_test" npm test
```
(Luôn chạy migration `npm run db:deploy` / `npx prisma migrate deploy` **trước** khi nạp dữ liệu mẫu `npm run db:seed`; có thể dùng `make test` theo Makefile — cổng Compose là `4300` cho app và `55433` cho PostgreSQL.
CI tự migrate trước rồi seed DB trống. Không dùng `db push`: nó bỏ qua CHECK/trigger.)
