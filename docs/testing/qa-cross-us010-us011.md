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

---

## 4. Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> **Nguyên tắc bảo toàn lịch sử:** Toàn bộ §1–§3 ở trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`, CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807)) và được giữ nguyên. Mục này bổ sung các liên kết triển khai phát sinh sau mốc `15d8051` và phân biệt rõ **đã viết mã** với **đã nghiệm thu**:

1. **Liên kết `US-012` / PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249) (`feat(disputes): hoàn thiện US-012 (#161–164) (#249)`, SHA `b328f68`):**
   - Hoàn thiện nhánh nối từ `TC-011-04` (`AC-011-04`, đánh dấu `NOT_OK` ở biên bản `RETURN`) sang luồng mở khiếu nại trực tiếp trên `/bookings/[id]/handover` (`POST /api/claims`) và phân xử (`POST /api/admin/claims/[id]/resolve`), kèm kiểm thử `tests/claim-opening.test.ts`, `tests/claim-settlement.test.ts`, `e2e/claim-settlement.spec.ts` (CI Run [#49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992) PASS).
   - Ở v2, luồng mở và phân xử tiếp tục được gia cố tại PR [#358](https://github.com/BTL-IT3180/gearloop/pull/358) (`#285`) và PR [#359](https://github.com/BTL-IT3180/gearloop/pull/359) (`#286`).
2. **Liên kết `US-013` / PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253) (`feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)`, SHA `48a6254`) và đồng bộ Q9 (PR [#346](https://github.com/BTL-IT3180/gearloop/pull/346), `#280`):**
   - Ràng buộc Admin không được khóa tài khoản khi người dùng đang có lượt thuê ở giai đoạn giao nhận (`APPROVED`, `PICKED_UP`, hoặc `RETURNED` chưa quyết toán/còn claim trong cửa sổ 48h), giúp bảo vệ luồng bàn giao `US-010`/`US-011` không bị gián đoạn giữa chừng.
3. **Các cập nhật v2 trực tiếp trên luồng `US-010` / `US-011`:**
   - **Bảo mật ảnh & biên bản bất biến:** PR [#337](https://github.com/BTL-IT3180/gearloop/pull/337) (`#281`, xác thực quyền đọc ảnh riêng tư, magic bytes, 5 MB), PR [#338](https://github.com/BTL-IT3180/gearloop/pull/338) (`#282`, dọn tệp bỏ dở), PR [#353](https://github.com/BTL-IT3180/gearloop/pull/353) (`#283`, ngăn sửa/xóa biên bản tình trạng và liên kết ảnh — `tests/condition-report-immutability.test.ts`).
   - **Điểm nhận đồ `PickupPoint` & OTC một lần (`E-R8`, `E-R6`):** PR [#371](https://github.com/BTL-IT3180/gearloop/pull/371) & PR [#375](https://github.com/BTL-IT3180/gearloop/pull/375) (`#289`, khắc phục ghi chú chưa có `PickupPoint` ở đầu báo cáo); PR [#376](https://github.com/BTL-IT3180/gearloop/pull/376) (`#290`, xác thực OTC một lần theo giai đoạn & idempotent `NTF-007`/`NTF-008` — `tests/handover-otc.test.ts`).
   - **Tất toán cọc 48h bằng job nền:** PR [#350](https://github.com/BTL-IT3180/gearloop/pull/350) (`#284`, khắc phục ghi chú on-read ở §3 — `tests/deposit-cron-route.test.ts`).
4. **Phân biệt trạng thái triển khai vs nghiệm thu:**
   - Phần bàn giao gốc v1 (`TC-010-01..06`, `TC-011-01..06` tại `15d8051`) đã qua QA chéo Sprint 3; toàn bộ phần bổ sung ở `#249`, `#253` và các PR v2 nêu trên **đã viết mã** và vượt qua CI tự động (`#50473408809`), nhưng **chưa nghiệm thu cuối v2** — cần kiểm tra chéo độc lập theo vai trò tại `E4-F13` (`#324`, `#325`, `#328`) & `E4-F14`.
   - Truy vết đầy đủ: [`../planning/e4-f6-t4-traceability-reconciliation.md`](../planning/e4-f6-t4-traceability-reconciliation.md).
