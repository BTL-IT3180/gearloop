# Danh mục Dữ liệu Seed & Dự phòng Sự cố Demo Sprint 3

- **Mã công việc:** E3-F5-T2 (#171)
- **Lệnh nạp dữ liệu chuẩn:** `npm run db:seed` (từ [`src/db/seed.ts`](../../src/db/seed.ts))

## 1. Tài khoản demo chuẩn (Mật khẩu chung: `demo123`)

Tất cả 6 tài khoản dưới đây đều ở trạng thái hoạt động (`isActive = true`) sau khi seed:

| Vai trò (`Role`) | Email | Ghi chú sử dụng khi demo |
| --- | --- | --- |
| `ADMIN` | `admin@gearloop.local` | Duyệt/xử lý khiếu nại (`/disputes`), xem audit log |
| `OWNER` | `mai@gearloop.local` | Chủ sở hữu `Máy ảnh Sony A7 III + lens 28-70mm` và `Máy quay DJI Osmo Pocket 3` |
| `OWNER` | `lan@gearloop.local` | Chủ sở hữu `Lều cắm trại 4 người` và `Bếp du lịch + bình gas mini` |
| `RENTER` | `an@gearloop.local` | Người thuê chính (`Nguyễn Văn An`) |
| `RENTER` | `linh@gearloop.local` | Người thuê phụ (`Trần Thị Linh`) |
| `RENTER` | `huy@gearloop.local` | Người thuê phụ (`Lê Văn Huy`) |

### Lưu ý quan trọng về dữ liệu Booking sau khi seed
- **`npm run db:seed` KHÔNG tạo sẵn bất kỳ `Booking` nào.** Seed chỉ nạp: 6 user, 3 category kèm checklist mẫu, 4 thiết bị (`Item`), 240 dòng lịch `FREE` (60 ngày/thiết bị tính từ hôm nay theo UTC) và 3 cấu hình `PolicySetting` (`claim_window_hours=48`, `deposit_cap_percent=50`, `suspension_threshold=3`).
- Lý do: `src/db/seed.ts` kiểm tra số lượng `Booking`, `DepositLedger`, `AuditLog` trước khi wipe — chỉ cần một trong ba bảng có dữ liệu là seed bỏ qua để bảo vệ dữ liệu nghiệp vụ hiện có.
- Trạng thái booking đã được chủ đồ duyệt trong schema là **`APPROVED`** (không phải `CONFIRMED`). Nếu kịch bản demo cần một booking ở trạng thái `APPROVED` hoặc `PICKED_UP`, hãy tạo trực tiếp lúc demo (ví dụ: `an@gearloop.local` đặt thuê `Sony A7 III` → `mai@gearloop.local` bấm duyệt).

## 2. Kiểm tra nhanh môi trường Docker trước giờ demo

1. Khởi động và build container production:
   ```bash
   docker compose up -d --build
   ```
2. Kiểm tra kết nối app & DB qua `http://localhost:4300/api/health` → kỳ vọng trả về `{"data":{"ok":true,"db":"up"}}`.
3. Mở sẵn 2 cửa sổ trình duyệt (thường + Ẩn danh) để chuyển nhanh giữa vai trò Renter/Owner và Admin.

## 3. Sao lưu & khôi phục dữ liệu mẫu (Docker PostgreSQL)

> Lưu ý trên Windows PowerShell: **không** dùng toán tử `>` để xuất file SQL vì PowerShell 5.1 ghi mặc định UTF-16LE làm `psql` lỗi khi khôi phục. Hãy xuất file trực tiếp trong container bằng `-f` rồi sao chép ra ngoài nếu cần.

- **Tạo bản sao lưu trước khi demo:**
  ```bash
  docker compose exec -T db pg_dump -U gearloop -d gearloop --clean --if-exists -f /tmp/gearloop-backup.sql
  docker compose cp db:/tmp/gearloop-backup.sql ./gearloop-backup.sql
  ```
- **Khôi phục về bản sao lưu đã chụp:**
  ```bash
  docker compose cp ./gearloop-backup.sql db:/tmp/gearloop-backup.sql
  docker compose exec -T db psql -U gearloop -d gearloop -v ON_ERROR_STOP=1 -f /tmp/gearloop-backup.sql
  ```
- **Đặt lại sạch hoàn toàn về dữ liệu seed ban đầu (khi muốn xóa hết booking test):**
  ```bash
  docker compose down -v
  docker compose up -d --build
  ```
