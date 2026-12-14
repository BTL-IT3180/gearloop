# Báo cáo QA chéo Sprint 3 — US-010 & US-011

- **Mã công việc:** E3-F5-T1 (#170)
- **Cặp thực hiện QA:** Pair P3 (`DucHieu111` & `QuocAnh-Nguyen`)
- **Phạm vi kiểm thử:** `src/server/services/condition-report.service.ts`, `src/server/services/upload.service.ts`, `src/lib/validation/condition-report.ts`, `src/features/bookings/ConditionReportForm.tsx`, `ConditionReportView.tsx`, `/bookings/[id]/handover`
- **Bằng chứng xác minh:** `tests/handover-lifecycle.test.ts` (6 case), `tests/handover-routes.test.ts` (4 case), `tests/condition-report-validation.test.ts` (7 case), `tests/upload-service.test.ts` (2 case), `e2e/handover-pickup-return.spec.ts` (1 case E2E); CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) @ `15d8051`.
- **Chênh lệch thuật ngữ ghi nhận:** Đặc tả gọi trạng thái đã duyệt là `CONFIRMED`; schema và code dùng `APPROVED`. Schema chưa có bảng `PickupPoint` (E-R8), nên bước nhận/trả không ràng buộc chọn điểm hẹn từ bảng riêng.

---

## 1. Kết quả kiểm thử US-010 (Xác nhận nhận đồ — 6 AC)

| Mã TC | Ánh xạ AC | Kịch bản kiểm thử | Loại luồng | Kết quả mong đợi & Bằng chứng | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-010-01 | AC-010-01 | Renter xác nhận nhận đồ trên đơn `APPROVED`: điền đủ checklist (`OK`/`NOT_OK`), tải ≥1 ảnh hợp lệ kèm `capturedAt` | Happy Path | Lưu `ConditionReport(PICKUP)`, chuyển `APPROVED -> PICKED_UP`, ghi `AuditLog(booking.pickup)`, phát `NTF-007` (`tests/handover-lifecycle.test.ts`, `e2e/handover-pickup-return.spec.ts`) | **Đạt (CI PASS)** |
| TC-010-02 | AC-010-02 | Renter bỏ trống mục checklist, chưa tải ảnh minh chứng hoặc chọn `NOT_OK` không ghi chú | Exception | Chặn chuyển trạng thái, giữ `APPROVED`, không tạo `ConditionReport`, trả `ERR-USR-013` (`tests/handover-lifecycle.test.ts`, `tests/condition-report-validation.test.ts`, `e2e/handover-pickup-return.spec.ts`) | **Đạt (CI PASS)** |
| TC-010-03 | AC-010-03 | Renter thực hiện nhận đồ trên đơn không ở trạng thái `APPROVED` (ví dụ `DEPOSIT_HELD`) | Exception | API/Service từ chối với HTTP 409 `ERR-USR-016` (`tests/handover-lifecycle.test.ts`) | **Đạt (CI PASS)** |
| TC-010-04 | AC-010-04 | Renter đánh dấu `NOT_OK` kèm ghi chú và ảnh cận cảnh vết xước có sẵn lúc nhận | Alternative | Lưu đầy đủ snapshot `NOT_OK` + ghi chú + ảnh ở `PICKUP`, chuyển `PICKED_UP`, đối chiếu được ở `getPendingClaim` (`tests/handover-lifecycle.test.ts`) | **Đạt (CI PASS)** |
| TC-010-05 | AC-010-05 | Tài khoản không phải Renter của đơn (Owner, Renter khác, Admin) gửi yêu cầu nhận đồ | Exception | Chặn truy cập và trả HTTP 403 `ERR-USR-008` (`tests/handover-lifecycle.test.ts`) | **Đạt (CI PASS)** |
| TC-010-06 | AC-010-06 | Tải lên tệp ảnh rỗng, quá 5MB, sai MIME/magic bytes (không phải JPG/PNG), quá 10 ảnh, hoặc thiếu/sai `capturedAt` | Exception | Chặn ở `validateConditionPhotoFile`, `parseCapturedAt`, `saveConditionPhoto` và `parseConditionReportInput` (`tests/condition-report-validation.test.ts`, `tests/upload-service.test.ts`) | **Đạt (CI PASS)** |

---

## 2. Kết quả kiểm thử US-011 (Trả thiết bị & mốc 48h nhả cọc — 6 AC)

| Mã TC | Ánh xạ AC | Kịch bản kiểm thử | Loại luồng | Kết quả mong đợi & Bằng chứng | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-011-01 | AC-011-01 | Owner hoàn thành biên bản trả `RETURN` đủ checklist + ảnh + `capturedAt` trên đơn `PICKED_UP` | Happy Path | Chuyển `PICKED_UP -> RETURNED`, DB trigger ghi `returnedAt`, tính hạn 48h (`autoReleaseDeadlineAt`), phát `NTF-008` (`tests/handover-lifecycle.test.ts`, `e2e/handover-pickup-return.spec.ts`) | **Đạt (CI PASS)** |
| TC-011-02 | AC-011-02 | Owner gửi xác nhận trả thiếu mục checklist, thiếu ảnh hoặc `NOT_OK` thiếu ghi chú | Exception | Chặn chuyển trạng thái, giữ `PICKED_UP`, trả `ERR-USR-013` (`tests/handover-lifecycle.test.ts`) | **Đạt (CI PASS)** |
| TC-011-03 | AC-011-03 | Owner xác nhận trả khi đơn chưa ở trạng thái `PICKED_UP` (ví dụ `APPROVED`) | Exception | Từ chối với HTTP 409 `ERR-USR-017` (`tests/handover-lifecycle.test.ts`, `tests/handover-routes.test.ts`) | **Đạt (CI PASS)** |
| TC-011-04 | AC-011-04 | Owner đánh dấu `NOT_OK` ở biên bản `RETURN` kèm ghi chú + ảnh và mở khiếu nại | Alternative | Lưu `ConditionReport(RETURN)` bất biến; `getPendingClaim` hiển thị song song `PICKUP` & `RETURN` (`tests/handover-lifecycle.test.ts`, `tests/claim-review.test.ts`) | **Đạt (CI PASS)** |
| TC-011-05 | AC-011-05 | Kiểm tra sổ cọc trước 48h (24h) và sau 48h (49h) kể từ `returnedAt` khi không có khiếu nại | Happy Path | Trước 48h giữ nguyên HOLD; từ 48h trở đi `listUserDepositHistory` tự ghi `RELEASE`, chuyển `CLOSED`, phát `NTF-009` (`tests/handover-lifecycle.test.ts`, `tests/deposit-history.test.ts`) | **Đạt (CI PASS)** |
| TC-011-06 | AC-011-06 | Người không phải Owner của thiết bị (Renter, Owner khác, Admin) gửi xác nhận trả đồ | Exception | Trả HTTP 403 `ERR-USR-008` (`tests/handover-lifecycle.test.ts`) | **Đạt (CI PASS)** |

---

## 3. Ghi nhận lỗi & hạn chế thực tế

Xem bảng theo dõi chi tiết tại [bug-log-sprint-3.md](./bug-log-sprint-3.md) (`BUG-S3-01`, `BUG-S3-02` đã xác minh pass trên CI; ghi nhận giới hạn `capturedAt` lưu ở `AuditLog.detail` không đọc EXIF và nhả cọc 48h chạy on-read khi truy vấn).
