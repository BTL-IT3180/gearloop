# Danh sách lỗi & Theo dõi khắc phục Sprint 3

- **Mã công việc:** E3-F5-T1 (#170)
- **Cặp thực hiện QA:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`)
- **Môi trường kiểm thử:** Dữ liệu seed chuẩn (`src/db/seed.ts`) và CI PostgreSQL 16 (run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) @ `15d8051`)

## 1. Theo dõi lỗi đã ghi nhận

| Mã lỗi | Phân hệ | Mô tả & Bằng chứng kiểm tra thực tế | Chủ sở hữu xử lý | Mức độ | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `BUG-S3-01` | US-010 (`bookings` / `handover`) | Kiểm tra hiển thị dấu thời gian (`capturedAt`) trên ảnh minh chứng biên bản nhận đồ: `condition-report.service.ts` trích xuất `capturedAt` từ `AuditLog` (`booking.pickup`/`booking.return`), `ConditionReportView.tsx` hiển thị rõ `Thời điểm chụp ảnh` và `Xác nhận hệ thống` theo múi giờ `Asia/Ho_Chi_Minh`. Đã xác minh qua `tests/condition-report-validation.test.ts` (7 case), `tests/handover-lifecycle.test.ts` (6 case) và `e2e/handover-pickup-return.spec.ts` (CI `#49315019807`). *(Lưu ý giới hạn: `capturedAt` do client gửi được kiểm tra trong ±10 phút và lưu trong `AuditLog.detail`, chưa đọc metadata EXIF ảnh.)* | Pair P2 (`E3-F1`) | Thấp | **Đã xác minh / Pass trên CI** |
| `BUG-S3-02` | US-011 (`bookings` / `deposits`) | Đối chiếu thông báo `NTF-008` và mốc giữ cọc 48h ngay sau khi Owner xác nhận trả máy: `confirmBookingReturn` phát `NTF-008` cho Renter và trigger DB `check_booking_links` ghi `returnedAt` (UTC), trả về `autoReleaseDeadlineAt = returnedAt + 48h` hiển thị trên trang `/bookings/[id]/handover`. `deposit-history.service.ts` tự động `RELEASE` + chuyển `CLOSED` + phát `NTF-009` khi truy vấn từ mốc 48h trở đi (nếu không có `DamageClaim`). Đã xác minh qua `tests/handover-lifecycle.test.ts`, `tests/deposit-history.test.ts` và `tests/schema-integrity.test.ts` (CI `#49315019807`). *(Lưu ý: nhả cọc chạy on-read khi truy vấn `/deposits`, không chạy background cron.)* | Pair P2 / P4 (`E3-F2` + `E2-F5`) | Trung bình | **Đã xác minh / Pass trên CI** |

## 2. Khoảng trống chức năng (Implementation Gaps) ghi nhận cuối Sprint 3

| Mã | Phân hệ | Mô tả thực tế trên nhánh `main` (`15d8051`) | Tác động tới AC | Trạng thái |
| :--- | :--- | :--- | :--- | :--- |
| `GAP-S3-01` | US-012 (`disputes`) | Đã có trang `/disputes`, `/disputes/[id]` và API `POST /api/admin/claims/:id/review` (`OPEN -> UNDER_REVIEW`, đối chiếu 2 biên bản `PICKUP`/`RETURN`), nhưng **chưa có** API tạo `DamageClaim` và **chưa có** API/UI phân xử `POST /api/admin/claims/:id/resolve` (`DEDUCT`/`RELEASE`, `NTF-011`). | Chưa kiểm thử end-to-end `AC-012-02..06, 08` qua API/UI (phần ledger `DEDUCT`+`RELEASE` đã được test ở tầng service `tests/deposit-ledger.test.ts` và DB `tests/schema-integrity.test.ts`). | **Chưa triển khai (Open)** |
| `GAP-S3-02` | US-013 (`admin`) | Đã có trường `User.isActive`, `ItemStatus.SUSPENDED`, bảng `AuditLog` append-only và logic chặn đăng nhập `ERR-USR-011` / chặn Owner mở lại tin `SUSPENDED`, nhưng **chưa có** route `/admin/users`, `/admin/audit-logs`, `/api/admin/users/*`, `/api/admin/items/*`. | `AC-013-01..08` chưa thể thực thi qua API/UI quản trị. | **Chưa triển khai (Open)** |
| `GAP-S3-03` | US-004 / US-005 (`PickupPoint`) | `prisma/schema.prisma` chưa có bảng `PickupPoint` (E-R8), nên luồng xem chi tiết tin và đặt thuê chưa chọn điểm bàn giao cố định. | `AC-004-04` (phần PickupPoint) và `AC-005-10` chưa có dữ liệu/API tương ứng. | **Chưa triển khai (Open)** |
