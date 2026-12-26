# Kịch bản Demo Sprint 3 — Vòng đời giao nhận, tranh chấp & quản trị

- **Phạm vi:** 4 cảnh trình diễn trên bản chạy thật cho `US-010`, `US-011`, `US-012`, `US-013`.
- **Phân vai & điểm dừng:** xem [demo-role-assignment.md](./demo-role-assignment.md).
- **Dữ liệu seed, sao lưu & dự phòng sự cố:** xem [demo-seed-checklist.md](./demo-seed-checklist.md).
- **Thời lượng gợi ý:** 10–12 phút cho cả 4 cảnh.

> `npm run db:seed` **không tạo sẵn `Booking` nào**. Cảnh 1 vì vậy bắt đầu
> bằng việc Renter tự tạo một yêu cầu đặt thuê thật rồi Owner duyệt, để cả chuỗi
> `REQUESTED/DEPOSIT_HELD → APPROVED → PICKED_UP → RETURNED → DISPUTED/RESOLVED`
> diễn ra trọn vẹn trong buổi demo.

## 0. Chuẩn bị trước khi demo (2 phút)

1. Khởi động bản production và kiểm tra kết nối:
   ```bash
   docker compose up -d --build
   ```
   Mở `http://localhost:4300/api/health` → kỳ vọng `{"data":{"ok":true,"db":"up"}}`.
2. Chuẩn bị **2 cửa sổ trình duyệt** (thường + ẩn danh) hoặc dùng thao tác Đăng
   xuất/Đăng nhập giữa các vai. Mật khẩu chung của mọi tài khoản demo là
   `demo123`.
   - Renter: `an@gearloop.local`
   - Owner: `mai@gearloop.local` (chủ `Máy ảnh Sony A7 III + lens 28-70mm`)
   - Admin: `admin@gearloop.local`
3. Chuẩn bị sẵn 2 ảnh **JPG/PNG thật, ≤ 5 MB** trên máy (một ảnh cho biên bản
   nhận đồ, một ảnh cho biên bản trả đồ).
4. Mở sẵn `/items` để chọn thiết bị. Mỗi item có 60 ngày lịch `FREE` tính từ
   ngày seed; chọn khung 2 ngày còn trống trên trang chi tiết.

## Cảnh 1 — Nhận thiết bị (`US-010`) — Renter `an` · ~3 phút

1. Đăng nhập `an`, mở `/items`, tìm `Sony A7` và mở trang chi tiết
   `Máy ảnh Sony A7 III + lens 28-70mm`.
   - Chỉ nhanh: tỷ lệ cọc hiệu lực (không vượt trần `deposit_cap_percent`) và
     số tiền cọc tính từ giá trị thay thế; bảng bậc giá thuê; khung ngày còn
     trống.
2. Ở form **Đặt thuê thiết bị**, chọn **Ngày bắt đầu** / **Ngày kết thúc** là
   2 ngày liền nhau còn trống → xem **Ước tính tiền thuê** → bấm
   **Gửi yêu cầu đặt thuê**.
   - Kết quả: đơn được tạo (`DEPOSIT_HELD`), lịch các ngày đã chọn bị chiếm,
     tiền cọc được giữ trong sổ cọc; Owner nhận thông báo `NTF-001`.
3. Chuyển sang Owner `mai` (cửa sổ còn lại), mở `/requests`, tìm thẻ đơn vừa
   tạo và bấm **Duyệt đơn**.
   - Kết quả: đơn chuyển `APPROVED`; Renter nhận `NTF-002`.
4. Quay lại Renter `an`, mở `/bookings`, bấm **Xác nhận nhận đồ** trên thẻ đơn
   → trang `/bookings/<id>/handover`.
   - Trình diễn validation: bấm **Xác nhận nhận đồ** khi chưa điền checklist
     → form báo lỗi `ERR-USR-013` (yêu cầu hoàn thành biên bản trước khi tiếp
     tục).
   - Chọn **Đạt (OK)** cho từng mục checklist theo danh mục Máy ảnh, tải ảnh
     minh chứng ở mục đầu tiên, rồi bấm **Xác nhận nhận đồ**.
   - **Điểm dừng Cảnh 1:** trạng thái **Đang thuê** (`PICKED_UP`), biên bản
     **Biên bản nhận đồ (PICKUP)** được lưu và khóa; Owner nhận `NTF-007`.

## Cảnh 2 — Trả thiết bị (`US-011`) — Owner `mai` · ~2 phút

1. Owner `mai` mở `/requests`, thẻ đơn đang ở trạng thái **Đang thuê** → bấm
   **Xác nhận trả đồ** → trang `/bookings/<id>/handover`.
   - Biên bản **Biên bản nhận đồ (PICKUP)** đã khóa hiển thị song song để đối
     chiếu.
2. Điền biên bản `RETURN`: mục đầu tiên chọn **Có vấn đề (NOT_OK)** và nhập
   **Mô tả chi tiết khuyết tật (bắt buộc)** (ví dụ: “Có vết xước nhẹ ở thân
   máy khi trả”); các mục còn lại chọn **Đạt (OK)**; tải ảnh minh chứng cho
   mục `NOT_OK`; bấm **Xác nhận đã nhận lại đồ**.
   - **Điểm dừng Cảnh 2:** trạng thái **Đã trả đồ** (`RETURNED`), dòng
     “Đã xác nhận trả đồ lúc …” hiển thị theo giờ Việt Nam, biên bản `RETURN`
     lưu bất biến. Hệ thống tự ghi `returnedAt` (UTC) làm mốc mở cửa sổ khiếu
     nại `claim_window_hours` = 48 giờ; Renter nhận `NTF-008`.
   - Giải thích: mục `NOT_OK` trong biên bản trả là căn cứ để Owner mở khiếu
     nại trong cửa sổ 48 giờ.

## Cảnh 3 — Phân xử tranh chấp (`US-012`) — Admin `admin` · ~3 phút

1. Owner `mai` vẫn ở `/bookings/<id>/handover`: ở form mở khiếu nại, chọn
   **Hạng mục hư hỏng** là mục vừa đánh `NOT_OK`, nhập **Số tiền yêu cầu
   (VND)** (không vượt tiền cọc của đơn) và **Lý do mở khiếu nại** → bấm
   **Gửi khiếu nại**.
   - Kết quả: khiếu nại `OPEN` hiển thị “Khiếu nại #<id> · Đang chờ phân xử”;
     Admin nhận `NTF-010`.
2. Chuyển sang Admin `admin` (cửa sổ ẩn danh), mở `/disputes` (hoặc
   `/notifications`) và bấm vào khiếu nại → `/disputes/<id>`.
   - Đối chiếu hai biên bản `PICKUP`/`RETURN` kèm ảnh, hạng mục khiếu nại và
     số tiền yêu cầu.
3. Bấm **Bắt đầu xem xét** → trạng thái **Đang xem xét** (`UNDER_REVIEW`).
4. Nhập **Số tiền trừ cọc (VND)** (ví dụ 40% tiền cọc), nhập **Lý do phân xử**
   → kiểm tra dòng xem trước “Trừ cọc: … · Hoàn lại: …” → bấm
   **Xác nhận phân xử**.
   - **Điểm dừng Cảnh 3:** trạng thái **Đã phân xử** (`RESOLVED`). Mở
     `/deposits` (hoặc truy vấn bảng `"DepositLedger"`) để chỉ ra 3 bút toán
     append-only theo thứ tự: `DEPOSIT_HELD` → `DEDUCT` phần trừ → `RELEASE`
     phần hoàn. Renter và Owner đều nhận `NTF-011`; Booking chuyển
     `RESOLVED`.

## Cảnh 4 — Quản trị & Audit (`US-013`) — Admin `admin` · ~3 phút

1. **RBAC:** khi đang là Renter/Owner mở `/admin` → nhận trang 403
   “Bạn không có quyền truy cập trang này.” (API `/api/admin/users` trả 403
   `ERR-USR-008`).
2. **Khóa/mở khóa tài khoản:** Admin mở `/admin` (chuyển tới `/admin/users`),
   tìm thẻ `huy@gearloop.local`, bấm **Khóa tài khoản** → nhập lý do → bấm
   **Xác nhận khóa tài khoản**.
   - Kết quả: thẻ hiển thị **Đã khóa** kèm lý do; `huy` nhận `NTF-012`.
   - Thử đăng nhập `huy@gearloop.local` / `demo123` → bị chặn với thông báo
     “Tài khoản của bạn đã bị tạm khóa…” (`ERR-USR-011`).
   - Admin bấm **Mở khóa tài khoản**, nhập lý do → **Xác nhận mở khóa**;
     `huy` đăng nhập lại thành công.
3. **Ẩn/bỏ ẩn tin đăng:** Admin mở `/admin/items`, chọn một tin **Đang mở** và
   không có lượt thuê đang diễn ra → bấm **Ẩn tin đăng**, nhập lý do → bấm
   **Xác nhận ẩn tin đăng**.
   - Kết quả: thẻ chuyển **Bị tạm khóa** kèm lý do; `NTF-013` được phát. Mở
     `/items/<id>` công khai thấy trang 404 (`ERR-USR-004`).
   - Quay lại `/admin/items`, bấm **Bỏ ẩn tin đăng**, nhập lý do → **Xác nhận
     bỏ ẩn tin** → thẻ trở lại **Đang mở** và tin hiển thị công khai.
4. **Điểm dừng Cảnh 4:** mở `/admin/audit-logs` (**Nhật ký kiểm toán**) và chỉ
   ra các bản ghi vừa phát sinh: người thực hiện (`actorId` của Admin), thời
   điểm (`createdAt`), hành động (`action`) và lý do đã nhập; nhật ký là
   append-only, không có thao tác sửa/xóa.

## Sự cố thường gặp & reset

- **App/DB chưa sẵn sàng:** kiểm tra `/api/health`; xem mục 2–3 trong
  [demo-seed-checklist.md](./demo-seed-checklist.md).
- **Còn booking cũ từ lần chạy trước:** khôi phục bản sao lưu, hoặc
  `docker compose down -v` rồi `docker compose up -d --build` để trở về dữ liệu
  seed sạch (không có booking), sau đó lặp lại Cảnh 1.
- **Upload ảnh bị từ chối:** kiểm tra đúng định dạng JPG/PNG thật, dung lượng
  ≤ 5 MB và đã chọn mục checklist tương ứng.
- **Thiếu thời gian:** ưu tiên Cảnh 1 → 2 → 3 (chuỗi nghiệp vụ lõi); có thể
  thay Cảnh 4 bằng cách mở `/admin/audit-logs` để chứng minh vết kiểm toán của
  Cảnh 3.
