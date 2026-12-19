# Sprint 4 · F13 — Kiểm tra P4 và bằng chứng kỹ thuật

**Phạm vi:** [#323](https://github.com/BTL-IT3180/gearloop/issues/323) và phần A [#327](https://github.com/BTL-IT3180/gearloop/issues/327). Phụ trách P4: Phạm Trung Anh / Đạt. Bản kiểm tra ngày 19/12/2026: [23a9028c51170b402abf0347f1b0121b399abc34](https://github.com/BTL-IT3180/gearloop/commit/23a9028c51170b402abf0347f1b0121b399abc34). **Đây không phải SHA phát hành đã chốt.**

## #323 — Kết quả đã xác minh

Dựng PostgreSQL 16.16 riêng, áp dụng 13 migration và dùng dữ liệu tổng hợp. Layout máy tính 1440 × 900; khung mô phỏng điện thoại 390 × 844 trên Linux. Không đặt đơn thật.

| Mẫu, 03–05/01/2027 | 03/01 | 04/01 | 05/01 | Lọc cả ba ngày |
|---|---|---|---|---|
| A | FREE | FREE | FREE | Xuất hiện |
| B | FREE | BOOKED | FREE | Không xuất hiện |
| C | FREE | BLOCKED | FREE | Không xuất hiện |
| D | FREE | Không có dòng | FREE | Không xuất hiện |

- **74/74 test cục bộ đạt:** `npx vitest run tests/public-item-repository.test.ts tests/item-search-validation.test.ts` (31 repository, 43 validation). [SQL và quy tắc đủ ngày FREE](https://github.com/BTL-IT3180/gearloop/blob/23a9028c51170b402abf0347f1b0121b399abc34/src/server/repositories/public-item-repository.ts#L62-L95).
- **Chromium 141: 2/2 tổ hợp tự động đạt.** Khoảng 03/01 một ngày thấy cả A–D; lọc 03–05/01 chỉ thấy A. Khoảng đảo hiển thị lỗi, sửa xong tìm lại được. Dùng Tab tới trường ngày kết thúc, có viền focus; Enter gửi bộ lọc. Từ chi tiết tin A, mở đăng nhập và xác nhận phiên RENTER. Không coi đây là kiểm tra đầy đủ về khả năng tiếp cận.
- **Firefox 142.0.1: 2/2 tổ hợp tự động đạt** trên cùng SHA và dữ liệu, ở desktop 1440 × 900 (28,2 giây) và khung mô phỏng điện thoại 390 × 844 (12,7 giây). Đã xác nhận cảnh báo ngày đảo, sửa và lọc lại, loại BOOKED/BLOCKED/thiếu ngày, focus trường ngày và phiên RENTER sau đăng nhập. Lần đầu headless không khởi chạy; lần kiểm tra sau dùng thư mục hồ sơ ghi được và trình kết xuất phần mềm. Tổng cộng **4/4 tổ hợp tự động** trên Chromium và Firefox; thời gian trên không phải thời lượng người dùng thật.
- [CI trên cùng SHA](https://github.com/BTL-IT3180/gearloop/actions/runs/50508342599): 755 Vitest, release Docker 48 E2E đạt; smoke dev 48 đạt ngay và 1 ca flaky qua khi chạy lại. Ca [claim-settlement.spec.ts:125](https://github.com/BTL-IT3180/gearloop/blob/23a9028c51170b402abf0347f1b0121b399abc34/e2e/claim-settlement.spec.ts#L119-L126) không thấy “Đang xem xét” ở lần đầu. Ghi riêng lần tái thử để Hiếu/Đức đối chiếu ở #329/#330, không đánh dấu lỗi đã hết.

### Phiếu quan sát độc lập, chưa chạy

Hiếu chọn người chưa xây luồng; không tự duyệt phần P4 đã làm, kể cả đăng nhập. Bắt đầu từ trang chủ trên phiên chưa đăng nhập. Chỉ giao mục tiêu: tìm thiết bị thuê được cả ba ngày, giải thích thiết bị nào không phù hợp, tiếp tục tới khi đăng nhập, tự sửa khoảng ngày đảo. Dừng trước xác nhận đặt thuê. Kiểm tra Tab/Shift+Tab, focus nhìn thấy, nhãn trường và khả năng tự sửa lỗi.

| Mã lượt | Thiết bị thật | Trình duyệt | Trạng thái |
|---|---|---|---|
| G01 | Máy tính | Chromium | Chưa chạy |
| G02 | Máy tính | Firefox | Chưa chạy |
| G03 | Điện thoại | Chromium | Chưa chạy |
| G04 | Điện thoại | Firefox | Chưa chạy |

Mỗi lượt ghi mã ẩn danh, SHA cuối, thiết bị/HĐH, phiên bản trình duyệt, thời điểm UTC+7, thời lượng, mục tiêu đạt/chưa đạt, trợ giúp, điểm vướng, kết quả kiểm tra tiếp cận và ảnh/video đã che dữ liệu. Chốt tỷ lệ tự hoàn thành trên lượt hợp lệ, yêu cầu 100%; hiện chưa có lượt quan sát. Không dùng số test tự động thay số người thử.

## #327 — Chuẩn bị đối chiếu phần A

Giữ nguyên [v1 8/12 đề xuất](https://github.com/BTL-IT3180/gearloop/issues/327#issuecomment-7838549002), chưa xác nhận độc lập. Không chấm v2 cho tới khi Hiếu/nhóm xác nhận SHA ứng viên ở [#332](https://github.com/BTL-IT3180/gearloop/issues/332). Giữ R1 vào mốc 6/12, R2 9,5/12, nghiệm thu R3 riêng.

| Tiêu chí | v1 | Việc kiểm tra lại trên SHA v2 |
|---|---:|---|
| A1 Cấu trúc | 2 | Đối chiếu đường gọi UI → service → repository và vị trí thực thi quy tắc |
| A2 Tài liệu | 1 | Đối chiếu AC đã duyệt với thiết kế, hợp đồng và bằng chứng |
| A3 Git | 1 | Ghi SHA, PR đã duyệt, lịch sử main; tách thay đổi đã có trước v2 |
| A4 Kiểm thử | 2 | Chạy cùng phương pháp v1, ghi retry và flaky riêng |
| A5 CI/phát hành | 1 | Đối chiếu lần chạy, build Docker và bản phát hành thật |
| A6 Phụ thuộc | 1 | Kiểm tra cài sạch, manifest, lockfile và cảnh báo |

## Bàn giao

- #325 do Đạt phụ trách; P4 hỗ trợ theo phân công. Ca đối soát: 2 ngày đặt, 2 ngày trống, 1 ngày bảo trì → tỷ lệ 50% (2/4).
- [#328](https://github.com/BTL-IT3180/gearloop/issues/328) có [ca đặt thật từ trình duyệt đến PostgreSQL](https://github.com/BTL-IT3180/gearloop/blob/23a9028c51170b402abf0347f1b0121b399abc34/e2e/renter-booking-journey.spec.ts#L107-L285), nhưng chưa thay cho ma trận AC và xác nhận độc lập trên SHA cuối.
- Không đóng #323, #327 hoặc Epic #269 chỉ dựa vào tài liệu này.
