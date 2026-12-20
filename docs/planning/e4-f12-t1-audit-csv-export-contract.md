# GearLoop #320 (`E4-F12-T1`) · Hợp đồng Đặc tả Xuất Nhật ký Kiểm toán ra Tệp CSV An toàn (`US-018`)

- **Issue:** [#320](https://github.com/BTL-IT3180/gearloop/issues/320) (`E4-F12-T1`, Parent: [#268](https://github.com/BTL-IT3180/gearloop/issues/268) `E4-F12`)
- **Trạng thái:** **ĐÃ CHỐT & ĐÃ TRIỂN KHAI.** Contract `#320` đã hợp nhất tại PR `#383`, API `#321` tại PR `#390`, và UI/E2E `#322` tại PR `#392`.
- **Phạm vi:** Chỉ xuất **nhật ký kiểm toán (`AuditLog`) đã lọc** ra tệp CSV cho quản trị viên (`ADMIN`), không làm báo cáo tổng hợp hay xuất dữ liệu người dùng thô.
- **Điều kiện tiên quyết:** Toàn bộ issue P0 đã đóng; phân quyền `US-001` và bộ lọc nhật ký `US-013` đã sẵn sàng và vượt qua CI.
- **Phụ trách & phối hợp:** P4 (`@tt-dat` phụ trách, `@trunganhpham19` hướng dẫn); `@Duc140610` hỗ trợ soạn thảo; P3 (`@DucHieu111` kiểm thử độc lập, `@QuocAnh-Nguyen` điều phối phân quyền).

---

## 1. Hợp đồng API (Đề xuất)

### `GET /api/admin/audit-logs/export`

- **Phân quyền (BR-018-01):**
  - Chỉ `ADMIN` đã đăng nhập và còn hoạt động (`User.isActive = true`, đối chiếu lại từ PostgreSQL).
  - Kiểm tra quyền và tham số **trước khi bắt đầu mở luồng gửi dữ liệu (stream)**:
    - Chưa đăng nhập → `401` JSON `{ error, code: "ERR-SYS-003" }`.
    - Không phải `ADMIN` (`OWNER`, `RENTER`) → `403` JSON `{ error, code: "ERR-USR-008" }`.
    - Tài khoản bị khóa → `403` JSON `{ error, code: "ERR-USR-011" }`.
- **Tham số bộ lọc (giữ đồng bộ với `/admin/audit-logs` của `US-013`):**
  - `from` (`YYYY-MM-DD`, tùy chọn), `to` (`YYYY-MM-DD`, tùy chọn): nếu `from > to` hoặc sai định dạng → `400 ERR-USR-003` (từ chối trước khi stream).
  - `action` (tùy chọn): lọc theo mã hành động (`booking.approve`, `claim.resolve`, `user.lock`, ...).
  - `entity` (tùy chọn): lọc theo loại đối tượng (`Booking`, `DamageClaim`, `User`, `Item`, ...).
- **Cơ chế đọc từng đợt & mốc chốt nhất quán (BR-018-02):**
  - Khi nhận yêu cầu hợp lệ, máy chủ cố định mốc thời gian chốt `cutoff = new Date()` (UTC) cho toàn bộ phiên xuất.
  - Chỉ đọc bản ghi thỏa mãn bộ lọc và `createdAt <= cutoff`.
  - Đọc theo từng đợt có giới hạn (ví dụ `batchSize = 500`), sắp xếp ổn định `ORDER BY createdAt DESC, id DESC` (hoặc `ASC` cố định) và phân trang bằng **con trỏ `(createdAt, id)`** của bản ghi cuối đợt (keyset pagination — **không dùng `OFFSET`**) để không bỏ sót hoặc lặp bản ghi khi có log mới phát sinh.
  - Ngừng đọc và giải phóng tài nguyên ngay khi `request.signal` báo client ngắt kết nối (`abort`).
- **Headers phản hồi thành công (`200 OK`):**
  - `Content-Type: text/csv; charset=utf-8`
  - `Content-Disposition: attachment; filename="audit-logs-YYYYMMDD-HHmmss.csv"`
  - `Cache-Control: no-store`

---

## 2. Danh sách cột cho phép & An toàn CSV (BR-018-03, BR-018-04)

### 2.1 Cột được phép xuất (Whitelist cố định)
| Thứ tự | Tên cột CSV | Nguồn dữ liệu | Ghi chú bảo mật |
| :-: | --- | --- | --- |
| 1 | `id` | `AuditLog.id` | Mã bản ghi |
| 2 | `createdAtUtc` | `AuditLog.createdAt` (ISO-8601 UTC) | Mốc thời gian chuẩn |
| 3 | `actorId` | `AuditLog.actorId` (`"SYSTEM"` nếu null) | Chỉ mã số, **không** xuất email/SĐT/tên riêng tư |
| 4 | `action` | `AuditLog.action` | Mã thao tác |
| 5 | `entity` | `AuditLog.entity` | Loại đối tượng |
| 6 | `entityId` | `AuditLog.entityId` | Mã đối tượng |
| 7 | `summary` | Trường tóm tắt an toàn (ví dụ `reason` đã làm sạch nếu có) | **Loại bỏ `detail` JSON thô** và mọi PII (`email`, `passwordHash`, token, địa chỉ riêng) |

### 2.2 Quy tắc mã hóa RFC 4180 & Chống CSV Formula Injection
1. **Chống công thức bảng tính (Formula Injection):** Với mọi ô chuỗi, nếu ký tự đầu tiên **sau khi bỏ qua khoảng trắng/tab/CR/LF ở đầu** thuộc tập `=`, `+`, `-`, `@`, `\t`, `\r` (ví dụ `  =CMD|...`, `+1+1`, `-2+3`, `@SUM(...)`), bắt buộc thêm tiền tố dấu nháy đơn `'` ở đầu ô để vô hiệu hóa công thức khi mở bằng Excel/LibreOffice/Google Sheets.
2. **Escape chuẩn RFC 4180:** Nếu ô chứa dấu phẩy (`,`), dấu nháy kép (`"`), hoặc ký tự xuống dòng (`\r`/`\n`), bao toàn bộ ô trong `"..."` và nhân đôi mọi dấu `"` bên trong thành `""`. Kết thúc mỗi dòng bằng `\r\n`.

---

## 3. Bản phác thảo giao diện nút Export

Trên màn hình `M-16` (`/admin/audit-logs`), đặt nút **`Xuất CSV`** ngay cạnh thanh bộ lọc hiện có:

```text
+-------------------------------------------------------------------------+
| Nhật ký kiểm toán                                         [ Xuất CSV ]  |
| Từ ngày: [ 2026-12-01 ]  Đến ngày: [ 2026-12-19 ]                       |
| Hành động: [ Tất cả v ]  Đối tượng: [ Tất cả v ]          [ Lọc ]       |
+-------------------------------------------------------------------------+
| ID | Thời điểm (UTC) | Actor | Hành động | Đối tượng | Mã | Tóm tắt     |
+-------------------------------------------------------------------------+
```

- Nút `Xuất CSV` mang nguyên bộ lọc đang chọn (`from`, `to`, `action`, `entity`).
- Nếu bộ lọc ngày lỗi (`from > to`), hiển thị lỗi `role="alert"` và không tải tệp.

---

## 4. Thiết kế dữ liệu & Kế hoạch chuyển đổi (Migration)

- **Kết luận migration:** **Không cần thay đổi schema hay tạo migration mới.**
- Dữ liệu đọc trực tiếp từ bảng `AuditLog` append-only hiện có (`id`, `actorId`, `action`, `entity`, `entityId`, `detail`, `createdAt`). Nếu lưu lượng lớn sau v2 có thể cân nhắc bổ sung index `(createdAt, id)` ở PR hạ tầng riêng.

---

## 5. Tiêu chí nghiệm thu (`AC-018-01` → `AC-018-06`) & Kế hoạch kiểm thử (`#321`/`#322`)

| Mã AC | Kịch bản kiểm thử | Kết quả mong đợi |
| --- | --- | --- |
| `AC-018-01` | Admin lọc theo ngày/hành động/đối tượng rồi xuất CSV | Tải về tệp `.csv` khớp đúng tập bản ghi đã lọc, đúng 7 cột whitelist |
| `AC-018-02` | Keyset batching & mốc chốt `cutoff` | Xuất nhiều đợt không bỏ sót, không trùng bản ghi ngay cả khi có `AuditLog` mới chèn vào trong lúc xuất |
| `AC-018-03` | Chặn sai quyền & khoảng ngày lỗi trước khi stream | Guest → `401`, Owner/Renter → `403 ERR-USR-008`, `from > to` → `400 ERR-USR-003` (JSON, không trả CSV) |
| `AC-018-04` | Chống CSV Formula Injection (kể cả có khoảng trắng phía trước) | Giá trị `=1+1`, `  =SUM(A1:A2)`, `+cmd`, `-1`, `@HYPERLINK(...)` đều được tiền tố `'` |
| `AC-018-05` | Escape ký tự đặc biệt RFC 4180 | Chuỗi chứa `,`, `"`, `\n` được bọc `"..."` và nhân đôi `""`, mở đúng cột trên trình đọc CSV |
| `AC-018-06` | Loại bỏ PII và `detail` thô | Tệp CSV không chứa `email`, `passwordHash`, token hay khối JSON `detail` thô |

---

## 6. Bảng phê duyệt Contract (`#320`)

| Vai trò | Người | Phạm vi | Trạng thái |
| --- | --- | --- | --- |
| Phụ trách chính (P4) | Đạt (`@tt-dat`) / Trung Anh (`@trunganhpham19`) | Phạm vi, AC/BR, keyset batching | Đã hợp nhất PR `#383`, `#390`, `#392` |
| Kiểm thử độc lập & Phân quyền (P3) | Hiếu (`@DucHieu111`) / Quốc Anh (`@QuocAnh-Nguyen`) | Xác nhận kịch bản kiểm thử (hợp lệ, sai quyền, công thức độc hại) & RBAC | ☑ Đã duyệt (`@DucHieu111` — PR `#383`) |
| DB Owner (P1) | Dũng (`@dungbim49`) | Xác nhận không cần migration DB | ☑ Đã duyệt qua issue `#320` / `#331` |
