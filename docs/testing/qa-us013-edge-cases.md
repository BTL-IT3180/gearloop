# Ghi nhận Trường hợp Đặc biệt & Kiểm toán US-013 (#172)

- **Phạm vi:** `src/features/admin/` và `src/app/(app)/admin/page.tsx`
- **Trường hợp biên ghi nhận:** Khi Admin tạm khóa tài khoản người dùng đang có lượt thuê ở trạng thái `CONFIRMED` hoặc `PICKED_UP`, hệ thống giữ nguyên toàn bộ bản ghi giao dịch trong database (hành vi xử lý tự động lượt thuê đang dở dang hiện ở trạng thái `[CẦN XÁC NHẬN]` theo đặc tả nguồn).
- **Vết kiểm toán (`audit_logs`):** Mọi thao tác khóa/mở khóa tài khoản và ẩn/bỏ ẩn tin đăng đều ghi nhận bất biến `admin_id`, hành động, thời điểm và lý do.