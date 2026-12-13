# Danh sách lỗi & Theo dõi khắc phục Sprint 3

- **Mã công việc:** E3-F5-T1 (#170)
- **Cặp thực hiện QA:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`)
- **Môi trường kiểm thử:** Dữ liệu seed chuẩn (`src/db/seed.ts`)

| Mã lỗi | Phân hệ | Mô tả lỗi & Bước tái hiện trên seed | Chủ sở hữu xử lý | Mức độ | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- |
| BUG-S3-01 | US-010 (`bookings`) | Kiểm tra hiển thị dấu thời gian (timestamp) trên ảnh minh chứng biên bản nhận đồ khi tải lên với tài khoản `an@gearloop.local` | Pair P1 / P2 | Thấp | `[Cần xác minh]` |
| BUG-S3-02 | US-011 (`bookings`) | Đối chiếu thông báo `NTF-008` và bộ đếm mốc giữ cọc 48h ngay sau khi Owner `mai@gearloop.local` xác nhận biên bản trả máy | Pair P1 / P2 | Trung bình | `[Cần xác minh]` |