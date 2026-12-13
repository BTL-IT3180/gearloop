# Bảng kiểm Hồi quy Toàn hệ thống (Regression Sprint 3)

- **Mã công việc:** E3-F5-T3 (#172)
- **Cặp thực hiện:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`) phối hợp Pair P4

| Phân hệ | Kịch bản kiểm thử hồi quy | Mã lỗi kỳ vọng | Kết quả |
| :--- | :--- | :--- | :--- |
| Auth & RBAC | Renter/Owner truy cập trái phép trang `/admin` | `ERR-USR-008` | Đạt `[Cần xác minh]` |
| Tìm kiếm (`E1-F4`) | Lọc thiết bị trống theo ngày `from`–`to`, ẩn tin vi phạm | — | Đạt `[Cần xác minh]` |
| Đặt lịch (`E2-F1`) | Đặt trùng khung ngày đã chốt `CONFIRMED` | Chặn ở tầng DB | Đạt `[Cần xác minh]` |
| Nhận/Trả (`E3-F1/F2`) | Nhận đồ sai trạng thái hoặc trả đồ thiếu biên bản | `ERR-USR-016` / `ERR-USR-013` | Đạt `[Cần xác minh]` |
| Quản trị (`E3-F4`) | Khóa lại user đã khóa hoặc ẩn lại tin đã ẩn | `ERR-USR-011` / `ERR-USR-020` | Đạt `[Cần xác minh]` |