# Danh mục Dữ liệu Seed & Dự phòng Sự cố Demo Sprint 3

- **Mã công việc:** E3-F5-T2 (#171)
- **Lệnh nạp dữ liệu chuẩn:** `npm run db:seed` (từ `src/db/seed.ts`)

## 1. Tài khoản demo chuẩn (Mật khẩu chung: `demo123`)
- **Renter:** `an@gearloop.local` (đã có sẵn booking `Sony A7 III` ở trạng thái `CONFIRMED`)
- **Owner chính:** `mai@gearloop.local` (chủ sở hữu thiết bị `Sony A7 III`)
- **Owner phụ:** `lan@gearloop.local` (chủ sở hữu đồ cắm trại phục vụ cảnh ẩn tin)
- **Admin:** `admin@gearloop.local` (xét xử khiếu nại, cọc `HOLD`, khóa user, ẩn tin)

## 2. Phương án xử lý nhanh khi trình chiếu
- Kiểm tra kết nối DB trước giờ demo qua `http://localhost:4300/api/health` (`{"data":{"ok":true,"db":"up"}}`).
- Mở sẵn 2 cửa sổ trình duyệt (thường + Ẩn danh) để chuyển nhanh giữa vai trò Renter/Owner và Admin.