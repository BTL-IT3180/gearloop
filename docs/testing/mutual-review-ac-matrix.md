# US-015 — Hướng dẫn sử dụng, kiểm thử và bảng đối chiếu AC đánh giá hai chiều (`E4-F9-T3 #313`)

Tài liệu này hướng dẫn cách sử dụng, kiểm thử (tự động và thủ công) tính năng **Đánh giá hai chiều sau quyết toán (`US-015`)** được triển khai theo hợp đồng [`e4-f9-t1-mutual-review-contract.md`](../planning/e4-f9-t1-mutual-review-contract.md) (`#311`), API/DB (`#312`) và giao diện/E2E (`#313`).

## 1. Cách sử dụng tính năng

### 1.1 Gửi đánh giá cho lượt thuê đã quyết toán
1. Đăng nhập bằng tài khoản `RENTER` hoặc `OWNER` đang hoạt động (`isActive = true`).
2. Mở danh sách lượt thuê:
   - Người thuê (`RENTER`): `/bookings` → chọn đơn đã đóng (`CLOSED`) hoặc đã giải quyết tranh chấp (`RESOLVED`) → bấm **"Đánh giá lượt thuê"** (hoặc **"Xem biên bản giao nhận"** để tới `/bookings/:id/handover#danh-gia`).
   - Chủ thiết bị (`OWNER`): `/requests` → chọn đơn `CLOSED` hoặc `RESOLVED` → bấm **"Đánh giá lượt thuê"** (tới `/bookings/:id/handover#danh-gia`).
3. Biểu mẫu **"Đánh giá lượt thuê #\<id\>"** chỉ hiển thị nút gửi khi lượt thuê thỏa đủ 3 điều kiện phía máy chủ (`BR-015-02`):
   - Trạng thái `CLOSED` hoặc `RESOLVED`;
   - Không còn khiếu nại (`DamageClaim`) ở trạng thái `OPEN` hoặc `UNDER_REVIEW`;
   - Số dư cọc trên `DepositLedger` bằng `0`.
4. Chọn số sao nguyên từ **1 đến 5** (hỗ trợ chuột và bàn phím), nhập nhận xét tùy chọn (≤ 500 ký tự), rồi bấm **"Gửi đánh giá"**.
5. Sau khi gửi thành công (`201 Created`): giao diện chuyển ngay sang trạng thái **"Bạn đã gửi đánh giá cho lượt thuê này."** và ẩn biểu mẫu để tránh gửi trùng.

### 1.2 Xem điểm tổng hợp ẩn danh trên hồ sơ
1. Mở trang hồ sơ `/users/:id` (từ liên kết tên tài khoản trên thanh điều hướng, liên kết **Hồ sơ của tôi** trong menu di động, liên kết tên chủ thiết bị/người thuê trên `/bookings/:id/handover`, hoặc thẻ **Chủ thiết bị** trên `/items/:id` khi đã đăng nhập).
2. Khối **"Uy tín đánh giá tổng hợp"** chỉ hiển thị:
   - Điểm trung bình làm tròn 1 chữ số thập phân (`★ X.X / 5`) và tổng số lượt đánh giá đã quyết toán (hoặc `Chưa có đánh giá nào (0 lượt).` khi `reviewCount = 0`).
   - **Không hiển thị** danh tính người chấm, nội dung nhận xét, mã lượt thuê hay chi tiết từng lượt thuê.
3. Người không có quyền xem hồ sơ (ví dụ hai người thuê không có lượt thuê chung) nhận thông báo không có quyền truy cập gọn gàng (không vỡ trang); gọi trực tiếp `GET /api/users/:id/review-summary` trả `403 ERR-USR-008` (chưa đăng nhập trả `401 ERR-SYS-003`).

## 2. Cách chạy kiểm thử tự động

```bash
# Kiểm thử unit/tích hợp DB (#312)
npm test -- tests/mutual-review.test.ts tests/mutual-review-routes.test.ts

# Kiểm thử toàn luồng E2E Playwright (#313)
npx playwright test e2e/mutual-review.spec.ts

# Chạy toàn bộ bộ kiểm thử trước khi phát hành
npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e
```

## 3. Bảng đối chiếu tiêu chí nghiệm thu (AC) của `US-015`

| Mã AC | Quy tắc (`BR`) | Mô tả tiêu chí nghiệm thu | Kiểm thử Unit / Tích hợp (`#312`) | Kiểm thử E2E Playwright (`#313` — `e2e/mutual-review.spec.ts`) |
| --- | --- | --- | --- | --- |
| `AC-015-01` | `BR-015-01`, `BR-015-02`, `BR-015-03`, `BR-015-04` | Happy path hai chiều trên lượt thuê `CLOSED` đã quyết toán (Renter chấm Owner và Owner chấm Renter độc lập, mỗi bên 1 lần; hồ sơ cập nhật đúng). | `tests/mutual-review.test.ts` (luồng 2 chiều `CLOSED`, `AuditLog("review.create")`), `tests/mutual-review-routes.test.ts` (`POST 201`) | Test 1: Renter chấm Owner (5★) trên desktop + Owner chấm Renter (4★) trên mobile (`390x844`), kiểm tra UI khóa gửi trùng, tải lại trang giữ trạng thái, kiểm tra cập nhật điểm/số lượt trên `/users/:id` và `/items/:id`. |
| `AC-015-02` | `BR-015-02`, `BR-015-03` | Happy path sau tranh chấp `RESOLVED` đã hoàn tất quyết toán (`DepositLedger` số dư = 0). | `tests/mutual-review.test.ts` (luồng 2 chiều `RESOLVED` sau `DEDUCT` + `RELEASE` = 0) | Test 1: Booking `RESOLVED` kèm `DamageClaim RESOLVED` + `DEDUCT`/`RELEASE` đưa số dư cọc về 0 → cả Renter (3★) và Owner (5★) gửi đánh giá qua UI thành công và cập nhật tổng hợp. |
| `AC-015-03` | `BR-015-02` | Chặn khi lượt thuê chưa `CLOSED`/`RESOLVED` (`CANCELLED`, `DISPUTED`, v.v.), còn claim `OPEN`/`UNDER_REVIEW` hoặc số dư cọc ≠ 0 → `409 ERR-USR-026`. | `tests/mutual-review.test.ts` (các trạng thái chưa quyết toán, claim mở, cọc còn dư) | Test 2 (Case D & E): `CANCELLED` và `DISPUTED` (kèm `DamageClaim OPEN`, cọc chưa quyết toán) → UI không hiển thị form gửi, API trả `409 ERR-USR-026`, so sánh tổng điểm & số lượt trước/sau không đổi. |
| `AC-015-04` | `BR-015-01`, `BR-015-06` | Chặn gửi trùng cho cùng `(bookingId, authorId)` (tuần tự hoặc đồng thời) → `409 ERR-USR-027`. | `tests/mutual-review.test.ts` (gửi trùng tuần tự + tương tranh `Promise.all` bắt `P2002`/`23505`) | Test 1 (sau khi gửi ẩn nút + reload vẫn ẩn) & Test 2 (Case B): gửi lại qua API trả `409 ERR-USR-027`, tổng điểm & số lượt trước/sau không đổi. |
| `AC-015-05` | `BR-015-03` | Máy chủ từ chối/không tin `targetId`/`authorId` giả mạo từ client, luôn tự suy ra người nhận từ `Booking`. | `tests/mutual-review.test.ts`, `tests/mutual-review-routes.test.ts` (Zod `.strict()` trả `400 ERR-USR-005`, DB lưu đúng `targetId` đối phương) | Test 2 (Case C): gửi `{ rating: 5, targetId }` và `{ rating: 5, authorId }` trực tiếp qua API → `400 ERR-USR-005`, tổng điểm & số lượt không đổi. |
| `AC-015-06` | `BR-015-04` | Validation `rating` nguyên `1..5` và `comment` ≤ 500 ký tự → `400 ERR-USR-005`; DB ép `CHECK (rating BETWEEN 1 AND 5)`. | `tests/mutual-review.test.ts` (Zod + SQL `CHECK` constraint), `tests/mutual-review-routes.test.ts` | Test 1 (client chặn khi chưa chọn sao) & Test 2 (Case C): API từ chối `"5"`, `4.5`, `0`, `6` với `400 ERR-USR-005`, tổng điểm & số lượt không đổi. |
| `AC-015-07` | `BR-015-05` | `GET /api/users/:id/review-summary` và khối hồ sơ chỉ trả/hiển thị `{ targetUserId, averageRating, reviewCount }`, không lộ người chấm, nhận xét hay chi tiết lượt thuê. | `tests/mutual-review.test.ts`, `tests/mutual-review-routes.test.ts` | Test 1: kiểm tra chính xác tập khóa API `["averageRating", "reviewCount", "targetUserId"]` và xác minh nội dung `/users/:id` không chứa tên người chấm, nội dung nhận xét hay `#bookingId`. |
| `AC-015-08` | `BR-015-05`, `BR-015-06` | Phân quyền: chưa đăng nhập → `401 ERR-SYS-003`; tài khoản khóa → `403 ERR-USR-011`; `ADMIN`/người ngoài gửi đánh giá hoặc người không có quyền xem hồ sơ → `403 ERR-USR-008`. | `tests/mutual-review.test.ts`, `tests/mutual-review-routes.test.ts` | Test 2 (Case A, F, G): người ngoài lượt thuê (`linh`) nhận `403 ERR-USR-008` cả UI/API (không lộ thông tin lượt thuê); `ADMIN` không thấy form và API trả `403 ERR-USR-008`; `linh` xem `/users/:anId` hiện lỗi phân quyền gọn gàng và API trả `403 ERR-USR-008`; khách chưa đăng nhập gọi API trả `401 ERR-SYS-003`. Mọi trường hợp đều đối chiếu tổng điểm/số lượt trước & sau không đổi. |
