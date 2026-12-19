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

---

## 3. Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> **Nguyên tắc bảo toàn lịch sử:** Các mục §1–§2 ở trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`, CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807)) và được giữ nguyên. Bảng dưới đây bổ sung liên kết triển khai sau mốc `15d8051`, đồng thời **phân biệt rõ giữa đã viết mã (`Implemented`) và đã nghiệm thu (`Accepted / Verified`)**:

| Mã mục gốc | Hồ sơ liên kết đã gộp sau `15d8051` | Trạng thái triển khai (`Implemented`) | Trạng thái nghiệm thu (`Accepted / Verified`) |
| :--- | :--- | :--- | :--- |
| `GAP-S3-01` (`US-012`) | v1: PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249) — `feat(disputes): hoàn thiện US-012 (#161–164) (#249)` (`b328f68`, tag `v1.0.0`, CI [#49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992)) · v2: PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`), PR [#358](https://github.com/BTL-IT3180/gearloop/pull/358) (`#285`), PR [#359](https://github.com/BTL-IT3180/gearloop/pull/359) (`#286`) | **Đã viết mã đầy đủ** (`POST /api/claims`, `POST /api/admin/claims/[id]/resolve`, `DEDUCT`/`RELEASE` theo số nguyên VND, khóa tương tranh, lý do Q10 ≥ 10 ký tự `ERR-USR-023`, `NTF-010`/`NTF-011`) | **Chưa nghiệm thu cuối v2** — đã qua kiểm thử tự động CI (`#49340117992` và `#50473408809`), đang chờ kiểm tra chéo độc lập 4 vai trò tại `E4-F13` (`#325`, `#326`, `#328`) & `E4-F14` |
| `GAP-S3-02` (`US-013`) | v1: PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253) — `feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)` (`48a6254`, `#165–#166`, CI [#49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992)) · v2: PR [#346](https://github.com/BTL-IT3180/gearloop/pull/346) (`#280`), PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`) | **Đã viết mã đầy đủ** (`/admin/users`, `/admin/items`, `/admin/audit-logs`, `/api/admin/{users,items,audit-logs}/*`, đồng bộ Q9 & guard HTTP 403) | **Chưa nghiệm thu cuối v2** — đã qua kiểm thử tự động CI (`#49340117992` và `#50473408809`), đang chờ kiểm tra chéo độc lập tại `E4-F13` (`#326`, `#328`) & `E4-F14` |
| `GAP-S3-03` (`PickupPoint`) | v2: PR [#371](https://github.com/BTL-IT3180/gearloop/pull/371) (`89afe51`) và PR [#375](https://github.com/BTL-IT3180/gearloop/pull/375) (`3562aa2`, Issue `#289`) | **Đã viết mã** (bảng `PickupPoint`, migration, seed, chọn & snapshot điểm nhận đồ công khai) | **Chưa nghiệm thu cuối v2** — đã qua CI `#50473408809`, chờ xác nhận độc lập `E4-F13` (`#323`, `#324`, `#328`) |
| `BUG-S3-02` *(lưu ý on-read 48h)* | v2: PR [#350](https://github.com/BTL-IT3180/gearloop/pull/350) (`19e52d0`, Issue `#284` — cron nền tự tất toán cọc đúng hạn 48h) | **Đã viết mã khắc phục hạn chế on-read** (`GET /api/cron/release-deposits`, `tests/deposit-cron-route.test.ts`) | **Chưa nghiệm thu cuối v2** — đã qua CI `#50473408809`, chờ xác nhận độc lập `E4-F13` & cấu hình cron triển khai |

Tham chiếu chuỗi truy vết đầy đủ: [`../planning/e4-f6-t4-traceability-reconciliation.md`](../planning/e4-f6-t4-traceability-reconciliation.md).
