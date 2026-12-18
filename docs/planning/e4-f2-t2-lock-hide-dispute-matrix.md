# E4-F2-T2 (#278) · Phê chuẩn ma trận khóa, ẩn tin và quyền khiếu nại

- **Issue:** [#278](https://github.com/BTL-IT3180/gearloop/issues/278) — `E4-F2-T2 · Phê chuẩn ma trận khóa, ẩn tin và quyền khiếu nại` (Parent: [#258](https://github.com/BTL-IT3180/gearloop/issues/258) `E4-F2`).
- **Ngày lập:** 17/12/2026 (UTC+7).
- **Nhánh:** `docs/e4-f2-t2-lock-hide-dispute-matrix` (base `main` @ `3547dba`).
- **Phạm vi:** chỉ tài liệu ("Chốt chính sách trước khi sửa lỗi"). **Không sửa** `src/`, `prisma/schema.prisma`, migration, ADR hay test. Mọi chỗ "code cần đổi" là việc của các task sửa lỗi sau khi tài liệu này được duyệt.
- **Trạng thái tài liệu:** **CHỜ DUYỆT** — xem [§7](#7-người-duyệt-và-điều-kiện-nghiệm-thu).
- **Tài liệu liên quan:** `docs/planning/e4-f2-t1-policy-decisions.md` (E4-F2-T1 #277, đang ở nhánh `docs/e4-f2-t1-policy-decisions`, **chưa có trên `main`**). T2 dùng lại các quyết định T1 về UTC+7, mốc 48h và "tiền thuê mô phỏng"; nếu T1 bị đổi khi duyệt thì §4 của T2 phải đồng bộ theo.

> [!IMPORTANT]
> Tài liệu này **không tự phê duyệt** quy tắc nào. "CHỐT (đề xuất)" chỉ có hiệu lực sau khi người duyệt ở §7 ký. Điểm gắn **CÒN CHỜ QUYẾT ĐỊNH** chưa đủ căn cứ nên phải do người được nêu tên quyết; việc phụ thuộc bị **tạm dừng** (§6.3).

## 0. Cách đọc

| Ký hiệu | Ý nghĩa |
| --- | --- |
| **GIỮ** | Đã chốt ở `backlog.md` §5 (Q2, Q9, Q10…); tài liệu chỉ xác nhận lại. |
| **CHỐT (đề xuất)** | Mâu thuẫn giữa quy tắc / schema / code được giải bằng một kết luận cụ thể; hiệu lực sau khi duyệt. |
| **CÒN CHỜ QUYẾT ĐỊNH** | Chưa chốt; kèm người cần duyệt. |

Quy ước trạng thái: spec dùng `CONFIRMED` ≈ `APPROVED` trong code. `REQUESTED` chỉ thoáng qua (chuyển ngay `DEPOSIT_HELD` trong cùng transaction, xem T1 §0). Hai cột "Hiện tại" trong các bảng nghĩa là **hành vi code ở `main` @ `3547dba`**, không phải kết luận.

**"Lượt thuê đang chạy"** (đơn vị Q9) = `DEPOSIT_HELD`, `APPROVED`, `PICKED_UP`, `RETURN_PENDING`.
**"Chưa quyết toán"** = `RETURNED` mà sổ `DepositLedger` của lượt thuê còn số dư > 0 (còn trong cửa sổ khiếu nại 48h, hoặc đã quá 48h nhưng chưa được đối soát tự hoàn, hoặc có `DamageClaim` ở `OPEN` / `UNDER_REVIEW`).
**"Đã quyết toán"** = số dư sổ cọc = 0 và booking ở `CLOSED` / `RESOLVED` / `CANCELLED`.

---

## 1. Mục 1 — Hiện trạng ngày 17/12/2026 và 3 bảng quyết định Q9

### 1.1 Hiện trạng đối chiếu (code ↔ schema ↔ quy tắc)

| # | Chủ đề | Quy tắc / tài liệu | Schema | Code hiện tại | Kết luận | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| H1 | Tập chặn của Q9 | `backlog.md:91` (Q9): khóa user bị chặn khi còn `DEPOSIT_HELD / APPROVED / PICKED_UP / RETURN_PENDING` | `Booking.status`, `DamageClaim.status`, `DepositLedger` | `ACTIVE_BOOKING_STATUSES` (`admin-user.repository.ts:9-14`) đúng 4 trạng thái đó. **Không** xét `RETURNED` chưa quyết toán hay claim `OPEN/UNDER_REVIEW` | Mở rộng tập chặn **khóa tài khoản** sang `RETURNED` chưa quyết toán (§1.2). Lý do: tài khoản bị khóa không đăng nhập được (`ERR-USR-011` ở mọi endpoint giao nhận) → người đó không mở/trả lời khiếu nại được trong 48h | CHỐT (đề xuất) — P3/Quốc Anh |
| H2 | Mã lỗi khi Admin ẩn tin bị chặn | Q9 chốt `ERR-USR-024`; `api-contract.md:231` ghi `ERR-USR-020` | — | `suspendItemListing` ném `ERR-USR-020` (`admin-item.service.ts:185`) | Admin ẩn tin bị Q9 chặn → **`ERR-USR-024`**. `ERR-USR-020` chỉ còn dành cho **Chủ đồ tự lưu trữ tin** (BR-003-04, không phải Q9). Cần sửa code + `api-contract.md:231` | CHỐT (đề xuất) — P3/Quốc Anh |
| H3 | Chủ đồ mở lại tin `SUSPENDED` | Q9: Owner không được tự bỏ ẩn; AC-003-08 / E-R9 | `ItemStatus.SUSPENDED` | `item.service.ts:145-148` ném `forbidden()` (403 `ERR-USR-008`) | Q9 chặn → **409 `ERR-USR-024`** (người này vẫn là chủ tin, vấn đề là trạng thái do Admin đặt, không phải thiếu quyền vai trò) | CHỐT (đề xuất) — P3/Quốc Anh |
| H4 | Tập chặn khi Chủ đồ lưu trữ tin | BR-003-04: chặn khi có booking `CONFIRMED`/`PICKED_UP`; Q9 nêu cả `DEPOSIT_HELD` | `ItemStatus.ARCHIVED` | `itemRepository.countActiveBookings` chỉ đếm `APPROVED, PICKED_UP, RETURN_PENDING` (`item.repository.ts:175-181`) → **bỏ sót `DEPOSIT_HELD`**; comment ghi `CONFIRMED` | Chặn cả `DEPOSIT_HELD` (đồng bộ với Admin). Chủ đồ muốn ẩn thì phải từ chối yêu cầu trước | CHỐT (đề xuất) — P3/Quốc Anh |
| H5 | Admin ẩn tin đã `ARCHIVED` | — | — | `suspendItemListing` chỉ chấp nhận `ACTIVE`; `ARCHIVED` → `ERR-SYS-002` (`admin-item.service.ts:176`). Tin vi phạm mà Chủ đồ đã tự lưu trữ thì Admin **không thể gắn `SUSPENDED`**, Chủ đồ sau đó tự mở lại được | Có cho phép `ARCHIVED → SUSPENDED` không? | **CÒN CHỜ QUYẾT ĐỊNH** — P3/Quốc Anh (đề xuất: cho phép, cùng lý do ≥ 10 ký tự) |
| H6 | `RETURN_PENDING`, `DISPUTED` | Q2, Q9 liệt kê `RETURN_PENDING`; schema comment | Có trong `enum BookingStatus` | **Không có chỗ nào ghi** hai giá trị này: trả đồ đi thẳng `PICKED_UP → RETURNED` (`condition-report.service.ts:462-466`); mở khiếu nại **không đổi** trạng thái booking (vẫn `RETURNED`); `resolveClaim` có nhận `DISPUTED` (`claim-review.service.ts:147`) nhưng không bao giờ gặp | Xem §2.2 | CHỐT (đề xuất) |
| H7 | Số tiền yêu cầu khiếu nại | §4 | `DamageClaim.amountRequestedVnd Int` | `openClaimSchema.amountRequestedVnd`: `nonnegative()` (cho phép 0), **không chặn trần** theo cọc (`claim-validation.ts:15-20`) | `0 < amount ≤ depositVnd` (§4.1) | CHỐT (đề xuất) |
| H8 | Quyền đọc bằng chứng ảnh | Chỉ các bên + Admin | `ConditionReportEntry.photoUrl` | `readConditionPhoto` chỉ `requireRole(ADMIN, OWNER, RENTER)` — **không kiểm tra người gọi có thuộc lượt thuê chứa ảnh không** (`upload.service.ts:92-119`) | Chỉ Renter/Owner của lượt thuê + Admin; còn lại 404 (§3.3) | CHỐT (đề xuất) — **lỗ hổng riêng tư**, ưu tiên sửa |
| H9 | Sai lệch 403/404 ở handover | — | — | `getBookingHandoverDetail`: id không tồn tại → 404; Renter/Owner không thuộc lượt thuê → 403 (`requireOwnership`) → **lộ sự tồn tại** | Non-party → 404 (§3.2) | CHỐT (đề xuất) |
| H10 | Mở rộng cửa sổ khiếu nại / mốc 48h | Q4, E-R4 (T1 §3.4) | `Booking.returnedAt` | `now − returnedAt ≥ 48h` → `ERR-USR-012` (`claim-review.service.ts:105`); tự nhả khi `returnedAt ≤ now − 48h`; chỉ chạy khi user mở "Lịch sử cọc" | **GIỮ** (đúng 48h = hết hạn). Cơ chế kích hoạt: xem T1 Q4-a | GIỮ + CÒN CHỜ (T1 Q4-a) |
| H11 | Tài liệu mâu thuẫn nội bộ | — | — | `docs/architecture/diagrams/README.md:41` nói route admin US-013 "absent"; `api-contract.md:228-232` ghi ✅ và code đã có `/api/admin/{users,items}/*` (commit `48a6254`) | Đánh dấu cần cập nhật README sơ đồ (ngoài phạm vi T2, không sửa ở đây) | Ghi nhận |

### 1.2 Bảng (a) — Khóa tài khoản (Admin: `ACTIVE → LOCKED`)

Áp dụng cho user là **Renter hoặc Owner** của lượt thuê (user có tin thì tính cả lượt thuê trên tin của mình). Thứ tự kiểm tra: xác thực/quyền Admin → `reason` (≥ 10 ký tự sau trim, `ERR-USR-023`) → user tồn tại (`ERR-USR-004`) → không phải Admin/chính mình (`ERR-USR-008`) → đang `ACTIVE` (`ERR-SYS-002` nếu đã khóa) → **Q9**.

| # | Trạng thái lượt thuê của user | Quyết định | Mã lỗi (HTTP) | Thông báo | Dữ liệu PostgreSQL dự kiến | Hiện tại |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | `DEPOSIT_HELD` (đã giữ cọc, chờ Owner duyệt) | **Từ chối** | `ERR-USR-024` (409) | "Không thể khóa tài khoản khi còn lượt thuê đang diễn ra." | Không ghi gì (transaction không ghi `User`, `AuditLog`, `Notification`). `CalendarDay` vẫn `BOOKED`; `DepositLedger` giữ nguyên 1 dòng `DEPOSIT_HELD` | Khớp |
| A2 | `APPROVED` (đã duyệt, chưa nhận) | **Từ chối** | `ERR-USR-024` (409) | như A1 | Như A1; `Booking.status` vẫn `APPROVED` | Khớp |
| A3 | `PICKED_UP` (đã nhận đồ) | **Từ chối** | `ERR-USR-024` (409) | như A1 | Như A1 | Khớp |
| A4 | `RETURNED`, chưa quyết toán, **chưa có claim**, còn trong cửa sổ 48h | **Từ chối** | `ERR-USR-024` (409) | như A1 (thông báo chung; xem Q-T2-3 về câu chữ riêng) | Như A1; `Booking.returnedAt` NOT NULL; `DepositLedger` còn `DEPOSIT_HELD` chưa có `RELEASE/DEDUCT` | **Lệch** — code cho khóa (không thuộc 4 trạng thái) |
| A5 | `RETURNED` quá 48h nhưng **chưa được đối soát** tự hoàn (sổ cọc còn số dư) | **Từ chối** cho tới khi đối soát xong (dòng `RELEASE` + `Booking → CLOSED`) | `ERR-USR-024` (409) | như A1 | Như A4. Sau đối soát: `DepositLedger` +1 `RELEASE`, `Booking.status = CLOSED`, `AuditLog ledger.auto_release` → chuyển sang A8 | **Lệch**; phụ thuộc T1 Q4-a |
| A6 | `RETURNED` + `DamageClaim.status = OPEN` | **Từ chối** | `ERR-USR-024` (409) | như A1 | Không ghi. `DamageClaim` giữ `OPEN`; `Booking.status` vẫn `RETURNED` (không dùng `DISPUTED`) | **Lệch** |
| A7 | `RETURNED` + `DamageClaim.status = UNDER_REVIEW` | **Từ chối** | `ERR-USR-024` (409) | như A1 | Như A6 với `UNDER_REVIEW` | **Lệch** |
| A8 | Đã quyết toán: `CLOSED` / `RESOLVED` (số dư cọc = 0), hoặc `CANCELLED` | **Cho phép** | — (200) | — | `User.isActive: true → false`; `AuditLog` +1 `{action:"user.lock", entity:"User", entityId, actorId, detail:{reason, previousStatus:"ACTIVE", nextStatus:"LOCKED", targetEmail, targetRole}}`; `Notification` +1 `NTF-012` cho user bị khóa. **Không** đổi `Booking`, `DepositLedger`, `CalendarDay`, `DamageClaim` | Khớp |
| A9 | Không có lượt thuê nào | **Cho phép** | — (200) | — | Như A8 | Khớp |

> Hệ quả đã biết của "Từ chối" ở A1–A7: Admin không thể khóa ngay user nguy hiểm khi còn lượt thuê đang chạy. Lối thoát đã có ở T1 §5.3–5.4 (hủy khẩn cấp trước `PICKED_UP`, hoãn khóa tới khi trả đồ + hết 48h). T2 **không** thêm ngoại lệ.

### 1.3 Bảng (b) — Quản trị viên đình chỉ tin (`ACTIVE → SUSPENDED`, hành động của Admin)

Chỉ xét các lượt thuê **trên tin đó**. Thứ tự kiểm tra: Admin → `reason` (`ERR-USR-023`) → tin tồn tại (`ERR-USR-004`) → trạng thái tin (xem H5) → **Q9**.

| # | Trạng thái lượt thuê trên tin | Quyết định | Mã lỗi (HTTP) | Thông báo | Dữ liệu PostgreSQL dự kiến | Hiện tại |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | `DEPOSIT_HELD` | **Từ chối** | `ERR-USR-024` (409) | "Không thể ẩn tin đăng khi còn lượt thuê đang diễn ra." *(câu chữ cần tách khỏi bản "khóa tài khoản", xem Q-T2-3)* | Không ghi. `Item.status` vẫn `ACTIVE` | Đúng hành vi, **sai mã** (`ERR-USR-020`) |
| B2 | `APPROVED` | **Từ chối** | `ERR-USR-024` (409) | như B1 | Như B1 | Như B1 |
| B3 | `PICKED_UP` | **Từ chối** | `ERR-USR-024` (409) | như B1 | Như B1 | Như B1 |
| B4 | `RETURNED` chưa quyết toán (chưa claim, còn 48h hoặc chờ đối soát) | **Cho phép** | — (200) | — | `Item.status: ACTIVE → SUSPENDED`; `AuditLog` +1 `{action:"item.suspend", entity:"Item", detail:{reason, previousStatus:"ACTIVE", nextStatus:"SUSPENDED", itemTitle, ownerId}}`; `Notification` +1 `NTF-013` cho Owner. **Không** đổi `Booking`/`DepositLedger`/`DamageClaim` — khiếu nại & tự hoàn tiếp tục chạy theo `bookingId` | Khớp |
| B5 | `RETURNED` + claim `OPEN` | **Cho phép** | — (200) | — | Như B4. `DamageClaim` giữ `OPEN` | Khớp |
| B6 | `RETURNED` + claim `UNDER_REVIEW` | **Cho phép** | — (200) | — | Như B4. `DamageClaim` giữ `UNDER_REVIEW` | Khớp |
| B7 | Đã quyết toán (`CLOSED`/`RESOLVED`/`CANCELLED`) hoặc không có lượt thuê | **Cho phép** | — (200) | — | Như B4 | Khớp |

Lý do khác bảng (a): ẩn tin chỉ tác động tin hiển thị/đặt mới; tiền cọc và khiếu nại của lượt thuê đã trả vận hành theo `Booking`, không phụ thuộc `Item.status`. **Điều kiện kiểm chứng:** màn hình khiếu nại/lịch sử cọc của Renter phải mở được khi tin `SUSPENDED` (`getItemById` hiện chặn non-owner/non-admin xem tin không `ACTIVE`, `item.service.ts:117-119` — chỉ áp dụng trang tin công khai; cần test để chắc không ảnh hưởng trang giao nhận/cọc).

Điểm kèm theo: `restore` (`SUSPENDED → ACTIVE`) của Admin **luôn cho phép** miễn có lý do hợp lệ (`ERR-USR-023`), ghi `AuditLog item.restore`, không phát thông báo (khớp `api-contract.md:232`).

### 1.4 Bảng (c) — Chủ đồ lưu trữ tin (`ACTIVE → ARCHIVED`, hành động của Owner)

Đây **không phải thao tác quản trị** → không cần `reason`, không bắt buộc Q10, không bắt buộc `AuditLog` (nếu có ghi `item.update` thì không chứa lý do). Mã lỗi là **`ERR-USR-020`** (BR-003-04), không phải `ERR-USR-024`.

| # | Trạng thái lượt thuê trên tin | Quyết định | Mã lỗi (HTTP) | Thông báo | Dữ liệu PostgreSQL dự kiến | Hiện tại |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | `DEPOSIT_HELD` | **Từ chối** | `ERR-USR-020` (409) | "Không thể ẩn tin đăng khi còn lượt thuê đang diễn ra." | Không ghi. Owner phải **từ chối** yêu cầu (`DEPOSIT_HELD → CANCELLED`, `RELEASE` cọc) rồi mới ẩn | **Lệch** — `countActiveBookings` bỏ sót `DEPOSIT_HELD` |
| C2 | `APPROVED` | **Từ chối** | `ERR-USR-020` (409) | như C1 | Như C1 | Khớp |
| C3 | `PICKED_UP` | **Từ chối** | `ERR-USR-020` (409) | như C1 | Như C1 | Khớp |
| C4 | `RETURNED` chưa quyết toán (chưa claim) | **Cho phép** | — (200) | — | `Item.status: ACTIVE → ARCHIVED`. Không đổi `Booking`/`DepositLedger`. `CalendarDay` không đổi | Khớp |
| C5 | `RETURNED` + claim `OPEN` | **Cho phép** | — (200) | — | Như C4; `DamageClaim` giữ `OPEN` | Khớp |
| C6 | `RETURNED` + claim `UNDER_REVIEW` | **Cho phép** | — (200) | — | Như C4; `DamageClaim` giữ `UNDER_REVIEW` | Khớp |
| C7 | Đã quyết toán / không có lượt thuê | **Cho phép** | — (200) | — | Như C4 | Khớp |
| C8 | Tin đang `SUSPENDED` (bất kể lượt thuê), Owner bấm "Mở lại"/sửa/lưu trữ | **Từ chối** | `ERR-USR-024` (409) | Câu riêng: "Tin đăng đang bị quản trị viên đình chỉ, bạn không thể tự mở lại." | Không ghi; `Item.status` vẫn `SUSPENDED` | **Lệch** — 403 `ERR-USR-008` |
| C9 | Tin đang `ARCHIVED`, Owner mở lại (`ARCHIVED → ACTIVE`) | **Cho phép** | — (200) | — | `Item.status: ARCHIVED → ACTIVE` | Khớp |

---

## 2. Mục 2 — Chủ đồ không tự mở lại tin `SUSPENDED`; `RETURN_PENDING` / `DISPUTED`; lịch (Q2)

### 2.1 Tin `SUSPENDED`

**CHỐT (đề xuất):** Chỉ Admin mở lại tin `SUSPENDED` (`POST /api/admin/items/:id/restore`, có lý do ≥ 10 ký tự). Owner **không** được mở lại, **không** được sửa nội dung, **không** được chuyển sang `ARCHIVED` khi tin `SUSPENDED`. Mọi thao tác như vậy → **409 `ERR-USR-024`** (bảng C8). Phải áp dụng ở **mọi** đường vào (API `/api/items/mine/[id]`, server action, form), vì UI không phải chốt chặn. Cần đổi 403 → 409 ở `item.service.ts:145-148` và thông báo riêng (Q-T2-3).

### 2.2 `RETURN_PENDING` và `DISPUTED`

| Giá trị | Q2 / Q9 | Schema | Code | **Chốt** |
| --- | --- | --- | --- | --- |
| `RETURN_PENDING` | Có trong Q2 (giữ lịch) và Q9 (chặn khóa) | Có trong enum | Không có đường chuyển vào; trả đồ do **Owner** xác nhận, đi thẳng `PICKED_UP → RETURNED` | **Không dùng để nhận biết việc trả đồ.** Trả đồ = `Booking.status = RETURNED` **và** `Booking.returnedAt IS NOT NULL` **và** có `ConditionReport.phase = RETURN`. Giữ giá trị trong tập chặn Q9 **chỉ như dự phòng không tác dụng** (không dòng nào có giá trị này) |
| `DISPUTED` | Không có trong Q2/Q9 | Có trong enum | Không có đường chuyển vào; `resolveClaim` chấp nhận nhưng không bao giờ gặp | **Không dùng để nhận biết khiếu nại.** Khiếu nại = tồn tại `DamageClaim` với `status IN (OPEN, UNDER_REVIEW)` cho `bookingId`; `Booking.status` giữ `RETURNED` cho tới `RESOLVED` (Admin phân xử) hoặc `CLOSED` (tự hoàn) |

Quyết định xóa/giữ hai giá trị enum là việc DB: **CÒN CHỜ QUYẾT ĐỊNH (Q-T2-1)** — người duyệt: DB Owner + P3/Quốc Anh. Đề xuất: **giữ nguyên enum** (không migration), ghi chú "reserved/unused" ở tài liệu thiết kế sau khi duyệt, và không viết code mới phụ thuộc vào chúng.

### 2.3 Lịch (Q2)

**GIỮ Q2 (đã chốt 30/11/2026):** `CalendarDay.kind = BOOKED` xuyên suốt `DEPOSIT_HELD → APPROVED → PICKED_UP` (và `RETURN_PENDING` nếu từng xuất hiện); giải phóng về `FREE` khi bị **từ chối** hoặc **hủy** (`CANCELLED`).

- Khóa tài khoản, Admin ẩn tin, Owner lưu trữ tin **không** giải phóng lịch (ẩn/khóa chỉ được phép khi không còn lượt thuê chiếm lịch, trừ các ô đã `RETURNED` trở đi).
- Dữ liệu lịch của lượt thuê đã `RETURNED` trở đi: T2 **không đổi** quy tắc; chưa đối chiếu code giải phóng ô lịch sau `RETURNED` → để T1/QA xác nhận (không thuộc phạm vi Q2).

---

## 3. Mục 3 — Ma trận quyền thao tác và bằng chứng

### 3.1 Ai làm gì, ở trạng thái nào

| Thao tác | Vai trò được phép | Điều kiện ở **bản ghi** (phải là bên của lượt thuê) | Trạng thái booking cho phép | Lỗi khi sai trạng thái | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| Xác nhận **nhận đồ** (`POST /api/bookings/:id/pickup`) | `RENTER` | Chính là Renter của lượt thuê | `APPROVED`, chưa có biên bản `PICKUP` | `ERR-USR-016` (409) | Kèm biên bản tình trạng; sang `PICKED_UP`; phát thông báo Owner |
| Xác nhận **trả đồ** (`POST /api/bookings/:id/return`) | `OWNER` | Chính là chủ của tin trong lượt thuê | `PICKED_UP`, chưa có biên bản `RETURN` | `ERR-USR-017` (409) | Sang `RETURNED`, DB ghi `returnedAt` một lần; mở cửa sổ 48h |
| **Mở khiếu nại** (`POST /api/claims`) | `OWNER` **và** `RENTER` (**mỗi bên** đều có quyền) | Owner: chủ tin; Renter: renter của lượt thuê | `RETURNED`, `returnedAt` NOT NULL, `now − returnedAt < 48h`, chưa có claim, có mục `NOT_OK` ở biên bản `RETURN`, số dư cọc = `depositVnd` | `ERR-USR-018` (409) trạng thái/đã có claim; `ERR-USR-012` (409) quá hạn; `ERR-USR-013` (400) thiếu biên bản | Mỗi lượt thuê tối đa **1** claim. Admin **không** mở claim |
| **Bắt đầu xem xét** (`POST /api/admin/claims/:id/review`) | `ADMIN` | — | Claim `OPEN` (idempotent nếu đã `UNDER_REVIEW`) | `ERR-USR-018` (409) | Xem Q-T2-4 về lý do |
| **Phân xử** (`POST /api/admin/claims/:id/resolve`) | `ADMIN` | — | Booking `RETURNED` (hoặc `DISPUTED` — không xảy ra); claim `OPEN`/`UNDER_REVIEW` | `ERR-USR-018` (409) | Bắt buộc lý do (§5); `RESOLVED` |
| Xem biên bản giao nhận (`GET /api/bookings/:id/handover`) | `RENTER`, `OWNER`, `ADMIN` | Renter/Owner: phải là bên của lượt thuê; Admin: mọi lượt thuê, **chỉ đọc** | Mọi trạng thái | — | |
| Xem ảnh bằng chứng (`GET /api/uploads/condition-photos/:file`) | `RENTER`, `OWNER`, `ADMIN` | Như trên (ảnh phải thuộc biên bản của lượt thuê mà người gọi là bên) | Mọi trạng thái | — | **Code hiện tại chưa kiểm tra bên** (H8) |

**Về "mỗi bên đều có quyền gửi khiếu nại" — CHỐT (đề xuất): GIỮ như code và E-R4 / BR-012-08:** cả Owner và Renter được mở claim cho lượt thuê của mình, vì cả hai cần quyền chặn đồng hồ tự hoàn 48h (Renter phản đối nội dung `NOT_OK` ở biên bản trả; Owner đòi khấu trừ). Số tiền yêu cầu của **cả hai bên** là "số tiền đề nghị khấu trừ khỏi cọc" và theo §4 phải `0 < amount ≤ deposit`. **CÒN CHỜ QUYẾT ĐỊNH (Q-T2-2):** claim do Renter mở có ngữ nghĩa số tiền khó hiểu (Renter đề nghị trừ cọc của chính mình), có nên cho Renter mở claim với số tiền = cọc/giá trị tùy ý hay cần luồng "phản đối" riêng không có số tiền? — người duyệt: **P3/Quốc Anh; P2 Hoàng/Bảo** (kiểm tra chéo).

### 3.2 Khi nào **403**, khi nào **404**

Quy tắc chung (CHỐT, đề xuất), theo thứ tự kiểm tra:

1. Chưa đăng nhập / phiên hết hạn → **401** `ERR-SYS-003`.
2. Tài khoản đã bị khóa → **403** `ERR-USR-011` (người này đã biết tài khoản mình bị khóa; không lộ dữ liệu bên thứ ba).
3. **Vai trò** không nằm trong tập vai trò của thao tác (ví dụ Admin gọi `pickup`/`return`/`POST /api/claims`; Renter/Owner gọi `/api/admin/*`; Renter gọi `return`) → **403** `ERR-USR-008`. Sự tồn tại của *endpoint* không phải bí mật; không tiết lộ gì về tài nguyên.
4. Vai trò **đúng** nhưng **không phải bên** của tài nguyên (Renter xem/nhận đồ lượt thuê của người khác; Owner trả đồ/khiếu nại trên tin không phải của mình; xem ảnh không thuộc lượt thuê của mình) → **404** `ERR-USR-004`, **giống hệt** phản hồi khi id không tồn tại (cùng mã, cùng thông báo, không phân biệt được hai trường hợp). *Hiện tại code trả 403 ở đây* (`requireOwnership`) → lộ sự tồn tại; phải đổi.
5. Là bên của tài nguyên nhưng trạng thái không phù hợp → **409** (`ERR-USR-016/017/018/012`); dữ liệu sai dạng → **400** (`ERR-USR-005/013/019/023`).

Hệ quả cần sửa: thông báo `ERR-USR-004` hiện là "Tin đăng hiện không khả dụng." — không hợp ngữ cảnh lượt thuê/ảnh. **CÒN CHỜ QUYẾT ĐỊNH (Q-T2-3)** về cách dùng thông báo theo ngữ cảnh mà vẫn giữ mã và HTTP status giống nhau — **P3/Quốc Anh**.

### 3.3 Ai được đọc bằng chứng

| Đối tượng | Quyền | Ghi chú |
| --- | --- | --- |
| Renter của lượt thuê | Đọc biên bản `PICKUP` + `RETURN`, ảnh, ghi chú, claim (lý do, số tiền, trạng thái, kết quả phân xử) | Mọi trạng thái, kể cả sau `RESOLVED` |
| Owner (chủ tin) của lượt thuê | Như Renter | Tin `SUSPENDED`/`ARCHIVED` **không** làm mất quyền đọc |
| Admin | Đọc **mọi** biên bản/ảnh/claim, **chỉ đọc** ở màn giao nhận; chỉ Admin phân xử | Truy cập qua `/admin/claims/*` |
| Renter/Owner **không thuộc** lượt thuê | **Không** | 404 `ERR-USR-004`, không phân biệt "không tồn tại" |
| Chưa đăng nhập | Không | 401 |

Tên tệp ảnh không được xem là bí mật (không dựa vào "khó đoán" để bảo vệ).

---

## 4. Mục 4 — Số tiền khiếu nại, khoản khấu trừ của Admin, múi giờ, ngày và mốc 48h

### 4.1 Số tiền yêu cầu (`DamageClaim.amountRequestedVnd`)

**CHỐT (đề xuất):** số nguyên VND, **`0 < amountRequestedVnd ≤ Booking.depositVnd`** (= số dư cọc lúc mở claim; code đã bắt `balanceVnd === heldVnd === depositVnd`, `claim-review.service.ts:112-113`). Vi phạm → **400** `ERR-USR-005` (kèm tên trường "Số tiền yêu cầu"); không tạo `DamageClaim`, không ghi `AuditLog`, không phát thông báo, **không dừng** đồng hồ 48h. Trần dưới 0 và trần trên cọc kiểm trong **service** (trong cùng transaction đã khóa booking); gợi ý thêm `CHECK (amountRequestedVnd > 0)` ở DB: **CÒN CHỜ QUYẾT ĐỊNH (DB-1)** — DB Owner.

Hiện tại: cho phép `0` và không có trần → đổi ở task sửa lỗi (H7).

### 4.2 Khoản khấu trừ do Admin quyết (`amountAwardedVnd`)

**CHỐT (đề xuất):** `0 ≤ amountAwardedVnd ≤ số dư cọc (heldVnd)`, số nguyên; nếu gửi kèm `deductPercent` (0–100) thì `amountAwardedVnd` phải bằng `round-half-up(heldVnd × percent / 100)` (hàm `calculateDeductionVnd`), sai → **400** `ERR-USR-019`. **Có thể bằng 0** (Admin bác yêu cầu):

| `amountAwardedVnd` | `DepositLedger` thêm | `DamageClaim` | `Booking.status` | `AuditLog.detail.outcome` |
| --- | --- | --- | --- | --- |
| `0` | **chỉ** `RELEASE = heldVnd` (không có `DEDUCT`, vì sổ chỉ nhận số tiền ≥ 1) | `status = RESOLVED`, `amountAwardedVnd = 0` (ghi 0, **không** để NULL) | `RESOLVED` | `RESOLVED_RELEASE` |
| `0 < x < heldVnd` | `DEDUCT = x` **và** `RELEASE = heldVnd − x`, cùng `eventKey = claim:{id}:resolve` | `RESOLVED`, `amountAwardedVnd = x` | `RESOLVED` | `RESOLVED_DEDUCT` |
| `= heldVnd` | **chỉ** `DEDUCT = heldVnd` | `RESOLVED`, `= heldVnd` | `RESOLVED` | `RESOLVED_DEDUCT` |

Khớp code hiện tại (`claim-review.service.ts:168-186`). Mã `ERR-USR-019` dùng cho mọi vi phạm số tiền/phần trăm của phân xử (thông báo hiện là "Tỷ lệ trừ cọc phải từ 0% đến 100%." — chưa nói tới "vượt quá số dư"; đưa vào Q-T2-3).

**CÒN CHỜ QUYẾT ĐỊNH (Q-T2-5):** Admin có được trao **nhiều hơn** `amountRequestedVnd` không? Code cho phép (chỉ chặn `> heldVnd`). Đề xuất: **không vượt** số yêu cầu — **P3/Quốc Anh; P2 Hoàng/Bảo**.

### 4.3 Múi giờ, ngày đầu/cuối, mốc 48h

Dùng nguyên quyết định T1 §3.1 (CHỐT, đề xuất; cùng người duyệt):

1. **Múi giờ nghiệp vụ = `Asia/Ho_Chi_Minh`, UTC+7.** Thời điểm (`returnedAt`, `createdAt`, `resolvedAt`, `DepositLedger.createdAt`, `AuditLog.createdAt`) lưu **instant UTC**, hiển thị UTC+7.
2. **Ngày đầu và ngày cuối đều được tính** (inclusive). Cột `@db.Date` (`startDate`, `endDate`) là ngày dương lịch VN. Thuê `2026-12-20 → 2026-12-22` = **3 ngày**; cùng ngày = **1 ngày**. Số ngày chỉ ảnh hưởng tiền thuê; **không** dùng cho cửa sổ khiếu nại.
3. **Cửa sổ khiếu nại tính theo giờ, không theo ngày:** `deadline = returnedAt + 48h` (instant). Mở được khi `now < deadline`.
4. **Đúng mốc 48h:** `now == returnedAt + 48h` → **hết hạn**, `ERR-USR-012` (409) và đủ điều kiện tự hoàn cọc. Hai biên khớp nhau (code đã dùng `>=`; **GIỮ**). Không có "ân hạn".
5. Hiển thị cho người dùng luôn quy về UTC+7 (ví dụ `returnedAt = 2026-12-17T10:00:00Z` = 17/12/2026 17:00; hạn = 19/12/2026 17:00 UTC+7).

`claim_window_hours` trong `PolicySetting` vẫn là nguồn giá trị (mặc định 48, nguyên dương) — GIỮ; T2 không đổi.

---

## 5. Mục 5 — Q10: lý do bắt buộc và nhật ký kiểm toán

**GIỮ Q10 (30/11/2026) + CHỐT (đề xuất) phạm vi:**

| Thao tác | Cần lý do | Quy tắc | Lỗi | Ghi lý do vào |
| --- | --- | --- | --- | --- |
| `user.lock` | Có | `reason.trim().length ≥ 10` | `ERR-USR-023` (400) | `AuditLog.detail.reason` |
| `user.unlock` | Có | như trên | `ERR-USR-023` | `AuditLog.detail.reason` |
| `item.suspend` | Có | như trên | `ERR-USR-023` | `AuditLog.detail.reason` |
| `item.restore` | Có | như trên | `ERR-USR-023` | `AuditLog.detail.reason` |
| `claim.resolve` (phân xử) | Có | như trên | `ERR-USR-023` (đã ánh xạ `reason` → 023, `claim-review.service.ts:137-140`) | `AuditLog.detail.reason` **và** `DepositLedger.reason` của các dòng `DEDUCT`/`RELEASE` |
| `claim.start_review` (OPEN → UNDER_REVIEW) | **CÒN CHỜ QUYẾT ĐỊNH (Q-T2-4)** — hiện **không** yêu cầu lý do | — | — | Hiện `AuditLog` chỉ có `fromStatus/toStatus` |
| `claim.open` (Renter/Owner) | **Không thuộc Q10** (không phải thao tác quản trị) | `reason.trim().length ≥ 1` (code hiện tại) | `ERR-USR-005` | `AuditLog.detail.reason` (đang ghi) |
| Owner lưu trữ tin | Không | — | — | — |

Quy tắc chi tiết:

- **Trim hai đầu trước khi đếm**; chuỗi chỉ gồm khoảng trắng = 0 ký tự. Đếm theo ký tự hiển thị của chuỗi sau trim (độ dài tối đa: **chưa chốt trong Q10**, tính vào Q-T2-4 để không bỏ sót).
- **Thứ tự lỗi:** kiểm tra lý do (`ERR-USR-023`) diễn ra **trước** mọi kiểm tra trạng thái Q9 (khớp code: `parseAdminModerationReason` chạy trước truy vấn); do đó lý do ngắn + còn lượt thuê → `ERR-USR-023`.
- Lưu **nguyên văn đã trim**; `AuditLog` **append-only** (không UPDATE/DELETE).
- Lý do ngắn/lỗi (400) hay Q9 từ chối (409): **không** ghi `AuditLog` thao tác (chỉ ghi khi thành công).
- **Không cam kết thời hạn xử lý hàng đợi (SLA):** Q10 đã chốt "không làm SLA hàng đợi". Màn hình và thông báo **không** được hứa "sẽ xử lý trong N giờ/ngày". Khiếu nại có thể `OPEN`/`UNDER_REVIEW` lâu tùy Admin; cửa sổ 48h chỉ ràng buộc **hạn mở** khiếu nại, không ràng buộc thời gian Admin xử lý.

---

## 6. Mục 6 — Ví dụ bắt buộc, nhóm chịu ảnh hưởng, người duyệt DB, điểm tạm dừng

### 6.1 Ví dụ (người thực hiện · trạng thái đầu · hành động · kết quả · dữ liệu)

Giả định chung: `O1` = Owner, `R1` = Renter, `A1` = Admin; booking có cọc `1.000.000 đ`.

**E1 — Khiếu nại không liên quan đến tiền.** `O1` · booking `#201` `RETURNED` (`returnedAt = 2026-12-17T03:00:00Z` = 10:00 UTC+7), biên bản trả có mục `NOT_OK` "Vỏ máy trầy"; `O1` chỉ muốn ghi nhận, **không đòi tiền** (`amountRequestedVnd = 0`) · gọi `POST /api/claims` · **chốt:** 400 `ERR-USR-005` (số tiền phải > 0); **không** có dòng `DamageClaim`, không `AuditLog`, không `NTF-010`; đồng hồ 48h **không dừng** → hết `2026-12-19T03:00:00Z` hệ thống tự `RELEASE 1.000.000`, `Booking → CLOSED`. *Hiện tại:* tạo được claim `amount = 0`. Ghi chú: MVP **không** có luồng khiếu nại phi tiền tệ; góp ý/phản ánh khác nằm ngoài `DamageClaim`. Nếu nhóm muốn có luồng này thì là quyết định mới (Q-T2-2).

**E2 — Khiếu nại đang mở.** `A1` khóa `O1` · `O1` có booking `#202` `RETURNED` + `DamageClaim #31` `OPEN` (`amountRequestedVnd = 400.000`) · **chốt:** `ERR-USR-024` (409), không ghi `User`/`AuditLog`/`Notification`. Cùng lúc `A1` **ẩn** tin của booking `#202` (không còn booking đang chạy khác) → **cho phép**: `Item.status = SUSPENDED`, `AuditLog item.suspend {reason}`, `NTF-013`; `DamageClaim #31` vẫn `OPEN`. `O1` thử mở lại tin đó → `ERR-USR-024`. *Hiện tại:* khóa `O1` **thành công** (lệch A6).

**E3 — Tiền đã tất toán.** `A1` khóa `R1` · booking `#203` `RESOLVED`, sổ cọc: `DEPOSIT_HELD 1.000.000`, `DEDUCT 300.000`, `RELEASE 700.000` (số dư 0), `DamageClaim.status = RESOLVED` · **chốt:** cho phép: `User(R1).isActive = false`, `AuditLog user.lock {reason, previousStatus:"ACTIVE", nextStatus:"LOCKED"}`, `NTF-012`; `Booking`/`DepositLedger`/`DamageClaim` giữ nguyên (không đụng sổ). Lịch sử cọc và biên bản của `#203` vẫn xem được với Owner và Admin.

**E4 — Số tiền yêu cầu bằng 0.** Biến thể của E1 ở góc nhìn kiểm thử: `R1` (Renter) mở claim cho `#204` `RETURNED` với `amountRequestedVnd = 0` → **400 `ERR-USR-005`**; `amountRequestedVnd = 1` → hợp lệ; `amountRequestedVnd = 1.000.000` (= cọc) → hợp lệ; `1.000.001` → **400 `ERR-USR-005`** (vượt cọc); đúng mốc `now = returnedAt + 48h` với số tiền hợp lệ → **409 `ERR-USR-012`**. Không dòng `DamageClaim` nào được tạo ở các ca 400/409.

**E5 — Khoản khấu trừ bằng 0.** `A1` phân xử `DamageClaim #32` (booking `#205`, cọc `1.000.000`, `amountRequestedVnd = 500.000`, `UNDER_REVIEW`), nhập `amountAwardedVnd = 0`, `reason = "Ảnh trả đồ không thấy vết hư hại"` (≥ 10 ký tự) · **chốt:** `DepositLedger` +1 `RELEASE 1.000.000` (không có `DEDUCT`), `DamageClaim #32.amountAwardedVnd = 0`, `status = RESOLVED`, `Booking #205 → RESOLVED`, `AuditLog claim.resolve {outcome:"RESOLVED_RELEASE", amountAwardedVnd:0, amountReleasedVnd:1000000, reason}`, `NTF-011` tới Owner + Renter. Nếu `reason = "  hết đồ  "` (6 ký tự sau trim) → `ERR-USR-023`, không ghi gì.

**E6 — 403 vs 404.** (a) `A1` gọi `POST /api/bookings/301/pickup` → **403** `ERR-USR-008` (sai vai trò). (b) `R2` (Renter) xem `GET /api/bookings/301/handover` mà `#301` là của `R1` → **404** `ERR-USR-004` (hiện: 403). (c) `R2` xin ảnh `…/condition-photos/<file của #301>` → **404** (hiện: 200, H8). (d) `R1` gọi `pickup` lúc `#301` đã `PICKED_UP` → **409** `ERR-USR-016`.

**E7 — Mốc 48h.** `returnedAt = 2026-12-17T10:00:00Z`: mở claim lúc `2026-12-19T09:59:59Z` → được; lúc `2026-12-19T10:00:00Z` → `ERR-USR-012` và đủ điều kiện tự hoàn.

### 6.2 Nhóm chịu ảnh hưởng và người phụ trách

| Nhóm / hạng mục | Việc bị ảnh hưởng nếu duyệt | Duyệt |
| --- | --- | --- |
| Quản trị / E3-F4 (khóa, ẩn tin) | Mở rộng tập chặn (A4–A7); đổi mã `ERR-USR-020 → 024` ở Admin ẩn tin (H2); thêm `ARCHIVED → SUSPENDED` nếu duyệt H5 | ☐ |
| Tin đăng / E1-F3 (Owner) | Chặn `DEPOSIT_HELD` khi lưu trữ (H4); Owner trên tin `SUSPENDED` trả 409 (H3) | ☐ |
| Giao nhận & bằng chứng / E3-F1 | 404 cho non-party; kiểm tra bên khi đọc ảnh (H8, H9) | ☐ |
| Khiếu nại & cọc / E3-F2, E3-F3 | `0 < amount ≤ deposit`; Admin award = 0; lý do Q10; Q-T2-4 | ☐ |
| Thông báo / E2-F2 | Câu chữ `ERR-USR-024` theo ngữ cảnh; không cần mã `NTF` mới | ☐ |
| Tài liệu / contract | `api-contract.md:231` (`ERR-USR-020` → `024`), `error-catalog.ts`, README sơ đồ (H11) | ☐ |
| QA / kiểm thử | Ma trận A/B/C, E1–E7, biên 48h, 403/404 làm test case | ☐ |

**Người phụ trách DB (DB Owner) cần duyệt** (T2 **không** có migration; các điểm sau chỉ để chốt hướng, **chưa thực thi**):

1. **DB-1:** `CHECK ("amountRequestedVnd" > 0)` trên `DamageClaim` (§4.1) và/hoặc chỉ kiểm ở service.
2. **DB-2:** Ràng buộc "tối đa 1 claim / lượt thuê" hiện chỉ ở service (`_count.claims > 0`); schema chỉ có `@@index([bookingId])` → có cần unique index không? (an toàn đồng thời)
3. **DB-3 (= Q-T2-1):** giữ hay bỏ `RETURN_PENDING`, `DISPUTED` trong `enum BookingStatus`.
4. **DB-4:** Xác nhận ví dụ dữ liệu ở §1.2–§1.4, E2, E3, E5 (các dòng `AuditLog`, `DepositLedger`, `DamageClaim`, `Notification`).

### 6.3 Các điểm phải **tạm dừng chờ phê duyệt**

| Việc | Chờ quyết định | Trạng thái |
| --- | --- | --- |
| Mở rộng tập chặn khóa tài khoản sang `RETURNED` chưa quyết toán + claim | H1 / A4–A7 | ⏸ Tạm dừng |
| Đổi mã Admin ẩn tin `ERR-USR-020 → ERR-USR-024`; cho phép ẩn tin `ARCHIVED` | H2, H5 | ⏸ Tạm dừng |
| Đổi 403 → 409 `ERR-USR-024` cho Owner mở lại tin `SUSPENDED` | H3 / C8 | ⏸ Tạm dừng |
| Thêm `DEPOSIT_HELD` vào chặn lưu trữ tin của Owner | H4 / C1 | ⏸ Tạm dừng |
| Đổi `openClaimSchema` (`> 0`, `≤ deposit`) | H7 / §4.1 | ⏸ Tạm dừng |
| Đổi 403 → 404 ở `handover`, `pickup`, `return`, `claims`; kiểm tra bên ở `readConditionPhoto` | H8, H9 / §3.2 | ⏸ Tạm dừng *(riêng H8 đề nghị làm sớm do lộ dữ liệu)* |
| Đổi `error-catalog.ts` câu chữ `ERR-USR-004/019/024` | Q-T2-3 | ⏸ Tạm dừng |
| Mọi thay đổi enum/CHECK/index | DB-1…3 | ⏸ Tạm dừng |
| **Không bị chặn:** GIỮ Q2, Q9-A (4 trạng thái), Q10, 48h `>=`, `Booking.returnedAt`, cơ chế ghi sổ cọc khi phân xử | — | ▶ Tiếp tục |

### 6.4 Danh sách **CÒN CHỜ QUYẾT ĐỊNH**

| Mã | Nội dung | Người cần duyệt |
| --- | --- | --- |
| Q-T2-1 / DB-3 | Giữ hay bỏ enum `RETURN_PENDING`, `DISPUTED` (đề xuất: giữ, không dùng) | DB Owner; P3/Quốc Anh |
| Q-T2-2 | Ngữ nghĩa số tiền khi **Renter** mở claim; có luồng khiếu nại phi tiền tệ không (đề xuất: không) | P3/Quốc Anh; P2 Hoàng/Bảo |
| Q-T2-3 | Câu chữ thông báo `ERR-USR-004`, `ERR-USR-019`, `ERR-USR-024` theo ngữ cảnh mà giữ nguyên mã/HTTP | P3/Quốc Anh |
| Q-T2-4 | `claim.start_review` có cần lý do ≥ 10 ký tự không; độ dài tối đa của lý do | P3/Quốc Anh |
| Q-T2-5 | Admin được trao nhiều hơn số yêu cầu không (đề xuất: không) | P3/Quốc Anh; P2 Hoàng/Bảo |
| H5 | Cho phép Admin ẩn tin đang `ARCHIVED` không (đề xuất: có) | P3/Quốc Anh |
| T1 Q4-a | Cách kích hoạt tự hoàn cọc (ảnh hưởng A5) | P3/Quốc Anh (+ DB Owner nếu dùng job) |
| DB-1, DB-2, DB-4 | §6.2 | DB Owner |

---

## 7. Người duyệt và điều kiện nghiệm thu

**Ngày lập:** 17/12/2026.

| Vai trò | Người | Trạng thái | Ngày duyệt | Ghi chú |
| --- | --- | --- | --- | --- |
| Phụ trách chính (P3) | **Quốc Anh** | ☐ **Chờ duyệt** | — | Duyệt toàn bộ §1–§6 |
| Người phụ trách cơ sở dữ liệu (DB Owner) | *(điền tên)* | ☐ **Chờ duyệt** | — | §6.2 (DB-1…4), ví dụ dữ liệu PostgreSQL |
| Nhóm chịu ảnh hưởng | Các nhóm ở §6.2 | ☐ **Chờ duyệt** | — | Xác nhận không xung đột kế hoạch task |
| Kiểm tra chéo P2 | **Hoàng / Bảo** | ☐ **Chờ duyệt** | — | Đối chiếu ví dụ E1–E7, biên 48h, 403/404 |

| Điều kiện nghiệm thu #278 | Nơi đáp ứng |
| --- | --- |
| Ngày lập 17/12/2026; người duyệt "Chờ duyệt" (P3/Quốc Anh, DB Owner, nhóm ảnh hưởng, P2 Hoàng/Bảo) | Đầu tài liệu và §7 |
| 3 bảng Q9 riêng cho khóa tài khoản / Admin đình chỉ tin / Owner lưu trữ tin, đủ trạng thái, có mã lỗi, thông báo, dữ liệu PostgreSQL | §1.2, §1.3, §1.4 |
| Owner không tự mở lại `SUSPENDED`; `ERR-USR-024`; `RETURN_PENDING`/`DISPUTED`; Q2 | §2 |
| Ma trận quyền, bằng chứng, 403/404 | §3 |
| `0 < amount ≤ deposit`, khấu trừ Admin có thể 0, UTC+7, ngày đầu/cuối, mốc 48h | §4 |
| Q10: ≥ 10 ký tự sau trim, `ERR-USR-023`, `AuditLog`, không SLA | §5 |
| Nhóm ảnh hưởng, DB Owner, điểm tạm dừng | §6.2–§6.4 |
| 5 ví dụ bắt buộc (không liên quan tiền, đang mở, đã tất toán, số tiền = 0, khấu trừ = 0) | §6.1 E1, E2, E3, E4, E5 |
| Mỗi mâu thuẫn có kết luận hoặc "CÒN CHỜ QUYẾT ĐỊNH" + người duyệt | §1.1 cột "Trạng thái", §6.4 |
