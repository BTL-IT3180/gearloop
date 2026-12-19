# E4-F13-T6 (#328): ma trận và bằng chứng đặt thuê thật

**Phạm vi:** chỉ thêm tài liệu kiểm thử, không thay đổi hệ thống. Tài liệu phục vụ vòng kiểm tra độc lập do Hiếu điều phối. Mốc tham chiếu main [`23a9028c51170b402abf0347f1b0121b399abc34`](https://github.com/BTL-IT3180/gearloop/commit/23a9028c51170b402abf0347f1b0121b399abc34); **không phải SHA phát hành đã chốt**, không dùng ma trận này để đóng [#328](https://github.com/BTL-IT3180/gearloop/issues/328).

## Cách dùng ma trận

Tải [qa-328-ac-matrix.csv](./qa-328-ac-matrix.csv) (UTF-8) và lọc theo cột `nhom`. Có **144 dòng riêng biệt**: **15** task cấp L3 của Epic 0, **95** mã US-001–US-013, và **34** mã đề xuất US-014–US-018 (6/8/8/6/6). Không cộng số dòng đề xuất vào mẫu số nghiệm thu v1.

- Nguồn nền: [WBS](../planning/gearloop_project_plan.md#L88-L107), [hồ sơ #299 §4](../planning/e4-f6-t4-traceability-reconciliation.md#4-chuỗi-truy-vết-đầy-đủ-us--br--ac--issue--pr--ca-kiểm-thử--lần-chạy), và các hợp đồng tương ứng trên cùng SHA. Liên kết từng dòng trong CSV được ghim vào bản đã đối chiếu. Cột ca kiểm thử là **đầu mối**, không phải kết luận các ca đều đã chạy riêng.
- `95` là số mã đánh số v1; `94` theo R3 là 95 trừ `AC-007-04` rút theo Q3. Hồ sơ cũ `92` còn trừ hai đề xuất cùng phụ thuộc `EXPIRED`: `AC-005-09` và `AC-009-04`. Giữ cả ba mã, giữ nguyên cách đếm lịch sử và không thử chúng như hành vi bắt buộc.
- Tại SHA tham chiếu, US-014 có API #389 nhưng UI/E2E #391/#394 chưa gộp; US-015 có API #387; US-016 có API #377, UI #379 chưa gộp; US-017 có API/UI #381/#382; US-018 có API #390, UI #392 chưa gộp. Đây là trạng thái tích hợp, **không phải phê duyệt đưa vào nghiệm thu cuối**.
- Cột người thử độc lập, SHA nghiệm thu, kết luận chưa được điền thay nhóm. Điền đầu vào, bước, mong đợi, thực tế, liên kết nhật ký/trace và bằng chứng DB đã ẩn danh cho mỗi dòng được giao. Theo từng AC bổ sung ca hợp lệ, sai quyền, sai trạng thái và giá trị dưới/đúng/trên ngưỡng nơi có yêu cầu. Ghi rõ khó tái hiện, bị chặn, skipped hoặc retry và nguyên nhân; không đánh dấu đạt vì bảng điều khiển CI xanh.
- [CI main 50508342599](https://github.com/BTL-IT3180/gearloop/actions/runs/50508342599) là bằng chứng tổng hợp tham chiếu. Job E2E dev ghi một ca phân xử flaky chạy lại, nên không dùng cho kết luận “mọi lượt đạt lần đầu”. Lượt booking dưới đây là lượt cục bộ riêng.

## Chạy lại ca đặt thật

**Bản thử:** 23a9028 · **Người thực hiện:** kiểm thử tự động phục vụ Trung Anh, không phải người duyệt độc lập · **Thời điểm:** đêm 19/12 sang 20/12/2026, UTC+7 · **Môi trường:** Chromium headless, Node/Next.js và PostgreSQL 16.16 cục bộ riêng, 13 migration áp dụng thành công, dữ liệu seed giả.

**Entrypoint:** `e2e/renter-booking-journey.spec.ts:107`. Dựng môi trường thử riêng theo [hướng dẫn](../guides/setup.md), migrate và seed trước khi chạy lệnh sau. Không chạy vào DB dùng chung hoặc production.

```sh
npx playwright test e2e/renter-booking-journey.spec.ts -g 'submits a real booking'
```

Chạy trên Chromium thực, không chặn hoặc mock `POST /api/bookings` trong ca này. Quá trình cục bộ dùng cấu hình chọn Chromium có sẵn và thêm bản in đã ẩn danh **sau các assert**; không sửa logic ứng dụng hoặc điều kiện test. **1/1 đạt; ca chạy 16,1 giây**.

| Mặt đối chiếu | Mong đợi | Thực tế đã xác minh, dữ liệu giả |
|---|---|---|
| Form và API | Renter chọn tin, khoảng 2 ngày và gửi qua server | HTTP 200; cùng ID trên phản hồi, thẻ đơn và PostgreSQL (ký hiệu B1) |
| Sau tải lại | Tách khoảng ngày đã đặt khỏi phần rảnh; trang đơn vẫn hiển thị B1 và giữ cọc | Trang tin/tài khoản tải lại đúng, thẻ đơn “Chờ duyệt (đã giữ cọc)” có 3.000.000 VND |
| Booking | Một đơn cùng tin, ngày và tiền cọc | B1 · `DEPOSIT_HELD` · 24–25/01/2027 · 3.000.000 VND |
| CalendarDay | Ngày thuê thuộc B1; các ngày ngoài khoảng không bị chiếm | 23/01 FREE; 24/01 BOOKED(B1); 25/01 BOOKED(B1); 26/01 FREE; 27/01 FREE |
| DepositLedger | Đúng một dòng giữ cọc của B1 | `DEPOSIT_HELD`, 3.000.000 VND, khóa sự kiện theo mẫu `booking:{id}:hold` đã được assert |

B1 là bí danh của ID thử; không đưa email, ID người dùng, URL kết nối, token hoặc log xác thực vào bằng chứng. Không gán cho ca này các kiểm tra chưa assert như giao thông báo NTF-001 hoặc toàn bộ nội dung snapshot địa điểm.

### Sai lệch đặc tả cần giữ dấu vết

- Bản mô tả AC-005-01 dùng `REQUESTED` và ví dụ tính giữ cọc theo tiền thuê. [API contract §4](../architecture/api-contract.md#4-đặt-lịch-s2--luồng-nhiều-bước-nhất) mô tả `REQUESTED` chỉ trong giao dịch, phản hồi/bản ghi sau hoàn tất giữ cọc là `DEPOSIT_HELD`. [Q1](../planning/e4-f2-t1-policy-decisions.md#d1--q1--giá-thuê--0-cọc-2050-giá-trị-thay-thế--trần-c1--owner-renter) lấy giá trị thay thế: 10.000.000 × 30% = 3.000.000 VND. “HOLD” là tên nghiệp vụ; kiểu lưu là `DEPOSIT_HELD`.
- Đối chiếu thêm [wireframe M04](../design/wireframes/m04-item-detail-booking.svg), [sơ đồ đặt đồng thời](../architecture/diagrams/sequence-concurrent-booking.puml), [mô hình giao dịch](../architecture/diagrams/erd-rental-transaction.puml). Không sửa ngược tài liệu lịch sử. Hai dòng AC-005-01 / AC-009-01 mới có bằng chứng kỹ thuật **một phần**, chưa nghiệm thu đầy đủ.

## Ca chặn và ca biên

Trên cùng SHA, chạy `npx vitest run tests/bookings-integration.test.ts tests/bookings-route.test.ts tests/bookings-validation.test.ts`: **40/40 đạt** (13 tích hợp PostgreSQL thật, 12 route, 15 validation; không dùng route test thay cho E2E). Tổng thời gian Vitest 5,09 giây.

| Phạm vi | Điểm đã xác minh cục bộ |
|---|---|
| Ngày | Ngày quá khứ bị chặn (`ERR-USR-002`); `endDate < startDate` bị chặn, cùng ngày cho phép một ngày thuê (không suy theo tiêu đề cũ “trước hoặc bằng”) |
| Trùng và trạng thái | Lịch BOOKED trả `409 ERR-USR-001`; ngày chưa mở/BLOCKED xử lý riêng `400 ERR-USR-005`; tin ẩn hoặc chủ bị khóa trả `404 ERR-USR-004` |
| Quyền | Guest, sai vai và tài khoản bị khóa bị chặn; chủ không thể tự thuê thiết bị của mình |
| Đồng thời | Hai yêu cầu cùng khung: một thành công, một 409, lịch chỉ gắn với đơn thắng và đúng một dòng giữ cọc |
| Bất biến | Sau đổi giá/cọc của tin, snapshot và dòng giữ cọc của đơn đã tạo không đổi |

Các trường hợp này chỉ xác minh nghiệp vụ đặt thuê ở tầng đã ghi; không suy rộng thành bộ nghiệm thu trọn US-001–US-018.
