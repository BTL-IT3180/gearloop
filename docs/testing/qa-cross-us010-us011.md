# Báo cáo QA chéo Sprint 3 — US-010 & US-011

- **Mã công việc:** E3-F5-T1 (#170)
- **Cặp thực hiện QA:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`)
- **Phạm vi kiểm thử:** `src/features/bookings/` (US-010: Nhận thiết bị tại điểm giao; US-011: Trả thiết bị & biên bản tình trạng)
- **Dữ liệu kiểm thử (Seed):** Tài khoản Renter `an@gearloop.local`, Owner `mai@gearloop.local` (mật khẩu chung `demo123`), thiết bị mẫu `Sony A7 III`.

---

## 1. Kết quả kiểm thử US-010 (Nhận thiết bị tại PickupPoint — 6 AC)

| Mã TC | Kịch bản kiểm thử | Loại luồng | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| TC-010-01 | Renter (`an@gearloop.local`) mở lượt thuê trạng thái `CONFIRMED`, điền đủ checklist tình trạng (`OK`/`NOT_OK`), ghi chú khuyết tật có sẵn và tải ảnh minh chứng có dấu thời gian | Happy Path | Hệ thống lưu biên bản nhận đồ, chuyển trạng thái Booking từ `CONFIRMED` sang `PICKED_UP` và kích hoạt mốc trách nhiệm bảo quản | Đạt `[Cần xác minh]` |
| TC-010-02 | Renter bỏ trống một mục bắt buộc trong checklist hoặc chưa tải ảnh minh chứng khi bấm xác nhận nhận đồ | Exception | Hệ thống chặn thao tác, không cho chuyển sang `PICKED_UP` và hiển thị thông báo thiếu thông tin biên bản | Đạt `[Cần xác minh]` |
| TC-010-03 | Renter thực hiện xác nhận nhận đồ trên một Booking không ở trạng thái `CONFIRMED` (ví dụ `PENDING` hoặc đã `PICKED_UP`) | Exception | API từ chối và trả về mã lỗi sai trạng thái `ERR-USR-016` | Đạt `[Cần xác minh]` |
| TC-010-04 | Tài khoản khác không phải Renter của lượt thuê (ví dụ `linh@gearloop.local` hoặc `mai@gearloop.local`) gọi thao tác nhận đồ | Exception | Hệ thống chặn truy cập và trả về mã lỗi sai quyền/sai người `ERR-USR-008` | Đạt `[Cần xác minh]` |

---

## 2. Kết quả kiểm thử US-011 (Trả thiết bị & mốc 48h nhả cọc)

| Mã TC | Kịch bản kiểm thử | Loại luồng | Kết quả mong đợi | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| TC-011-01 | Owner (`mai@gearloop.local`) hoàn thành biên bản trả thiết bị (đối chiếu checklist với biên bản nhận) và xác nhận trả máy | Happy Path | Booking chuyển sang trạng thái `RETURNED`, kích hoạt mốc đếm ngược 48h giữ cọc và gửi thông báo `NTF-008` | Đạt `[Cần xác minh]` |
| TC-011-02 | Owner bấm xác nhận trả thiết bị khi chưa lập hoặc chưa hoàn tất biên bản trả | Exception | Hệ thống chặn chuyển trạng thái và trả về mã lỗi thiếu biên bản `ERR-USR-013` | Đạt `[Cần xác minh]` |
| TC-011-03 | Kiểm tra cơ chế sau mốc 48h kể từ thời điểm `RETURNED` (không phát sinh khiếu nại hư hỏng) | Happy Path | Sổ cọc (`deposit_ledgers`) tự động giải phóng khoản cọc đang giữ (`HOLD` $\rightarrow$ nhả cọc cho Renter) | Đạt `[Cần xác minh]` |

---

## 3. Danh sách lỗi & Ghi nhận chuyển chủ sở hữu US

| ID | Mô tả hiện tượng / Lỗi | Bước tái hiện trên dữ liệu seed | Mức độ | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| BUG-S3-01 | Cần đối chiếu đồng bộ hiển thị dấu thời gian (timestamp) trên ảnh minh chứng biên bản nhận/trả khi chạy trên trình duyệt thực tế | 1. Đăng nhập `an@gearloop.local` (`demo123`)<br>2. Mở Booking `Sony A7 III` ở trạng thái `CONFIRMED`<br>3. Tải ảnh minh chứng tại bước nhận đồ và kiểm tra hiển thị thời gian | Thấp | `[Cần xác minh]` |