# E4-F2-T1 (#277) · Chốt chính sách tin đăng, tiền cọc và hủy lượt thuê

- **Issue:** [#277](https://github.com/BTL-IT3180/gearloop/issues/277) — `E4-F2-T1 · Chốt chính sách tin đăng, tiền cọc và hủy lượt thuê` (Parent: [#258](https://github.com/BTL-IT3180/gearloop/issues/258) `E4-F2`).
- **Ngày lập:** 17/12/2026 (UTC+7).
- **Nhánh:** `docs/e4-f2-t1-policy-decisions` (base `main` @ `3547dba`).
- **Phạm vi:** chỉ tài liệu. **Không sửa** `src/`, `prisma/schema.prisma`, migration hay test. Mọi chỗ "code cần đổi" bên dưới là việc của các task sửa lỗi sau khi tài liệu này được duyệt.
- **Trạng thái tài liệu:** **CHỜ DUYỆT** — xem [§9 Người duyệt](#9-người-duyệt-và-điều-kiện-nghiệm-thu).

> [!IMPORTANT]
> Tài liệu này **không tự phê duyệt** ADR-010 hay bất kỳ quyết định nào. Mục "Kết luận" là đề xuất chốt để nhóm ký duyệt; những điểm gắn **CÒN CHỜ QUYẾT ĐỊNH** chưa có đề xuất đủ căn cứ nên phải do người được nêu tên quyết.

## 0. Cách đọc

| Ký hiệu | Ý nghĩa |
| --- | --- |
| **GIỮ** | Đã chốt trong `backlog.md` §5; tài liệu chỉ xác nhận lại, code đang khớp hoặc chỉ lệch nhỏ. |
| **CHỐT (đề xuất)** | Mâu thuẫn giữa AC/ADR/code được giải bằng một kết luận cụ thể; hiệu lực sau khi người duyệt ký ở §9. |
| **CÒN CHỜ QUYẾT ĐỊNH** | Chưa chốt; kèm người cần duyệt. Việc phụ thuộc bị **tạm dừng** (xem §8). |

Thuật ngữ trạng thái: AC/spec dùng `CONFIRMED` ≈ `APPROVED` trong code/schema; `REQUESTED` là trạng thái thoáng qua — `createBookingRequest` chuyển ngay sang `DEPOSIT_HELD` trong cùng transaction (`booking.service.ts:287-294`), nên "đang chờ duyệt" thực tế là `DEPOSIT_HELD`.

Nguồn đối chiếu (đã đọc): `docs/planning/backlog.md:81-96`; `docs/requirements/business-rules.md` (E-R1…E-R9, BR-xxx, §3–§5); `docs/user-stories/gearloop_user_story_specs.md` (AC-002-x, AC-008-x, AC-009-x, BR-008-x/009-x); ADR-004/009/010; `prisma/schema.prisma`; `src/server/services/{booking,item,admin-user,deposit-history,claim-review,upload}.service.ts`; `src/lib/validation/{booking,item,date-range,condition-report}.ts`; `src/lib/error-catalog.ts`; `src/features/bookings/RenterBookingList.tsx`; `src/features/items/CreateItemForm.tsx`.

---

## 1. Bảng đối chiếu hiện trạng (backlog ↔ AC/BR ↔ ADR ↔ code/UI)

| # | Chủ đề | `backlog.md` (dòng) | AC / BR / ADR | Code / UI hiện tại | Kết luận | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | Cơ sở % cọc, giá > 0 | Q1 (83): % `replacementValueVnd`, 20–50%, ≤ `deposit_cap_percent`, giá > 0 | BR-002-02, BR-009-01 và ví dụ spec US-002 tính cọc trên **tổng tiền thuê** (30%×2 ngày×600.000) — `specs:199-200` | Tạo tin: `item.ts:73-107` (giá/giá trị > 0 → `ERR-USR-006`; % ngoài 20–50 → `ERR-USR-014`), `item.service.ts:58` (> cap → `ERR-USR-014`). Đặt thuê: `booking.ts:136-142` `round(replacementValueVnd×percent/100)`. **Lệch:** `updateItemSchema.rateTierInputSchema.pricePerDayVnd` cho phép `min(0)` (`item.ts:197`); `depositPercent` null → cọc 0 (`booking.ts:136-139`) | **GIỮ Q1** (cọc theo `replacementValueVnd`). **CHỐT:** giá/ngày mọi bậc giá `RateTier` phải > 0 kể cả khi sửa tin; mọi `Item` phải có `DepositPolicy`. Ví dụ spec US-002 (cọc theo tiền thuê) bị **vô hiệu** | CHỐT (đề xuất) |
| C2 | Hết hạn 24h / `EXPIRED` / `NTF-004` | Q3 (85): **không** triển khai | BR-005-04, BR-007-03, BR-009-04, AC-009-04 vẫn ghi `[ĐỀ XUẤT]` | Không có job hết hạn; `ERR-USR-015` có cờ `pending` (`error-catalog.ts:17`); `Notification` CHECK bỏ `NTF-004` (`schema.prisma:356`) | **GIỮ Q3.** Bốn mục BR/AC trên coi là **không áp dụng** trong 6 tuần | GIỮ |
| C3 | Múi giờ & "hôm nay" | Q11 (93): ngày bắt đầu ≥ hôm nay hợp lệ — **không nêu múi giờ** | BR-005-06 `[CẦN XÁC NHẬN]`; schema ghi "Thời gian: UTC" (`schema.prisma:3`) | "Hôm nay" = **ngày UTC** (`item.ts:35-41`, dùng ở `booking.ts:52,90`, `CreateItemForm.tsx:27-33`). Lệch 7 giờ so với người dùng VN | **CHỐT** UTC+7 làm múi giờ nghiệp vụ (§3.1). Code cần đổi sau duyệt | CHỐT (đề xuất) |
| C4 | Ngày đầu/cuối, thuê trong ngày | — | AC-002-05, BR-002-03, `ERR-USR-003`: "ngày kết thúc **phải sau** ngày bắt đầu" | `dateRangeSchema`: `endDate >= startDate`, "thuê cùng ngày hợp lệ" (`date-range.ts:11-17`); `countInclusiveDays` tính cả hai đầu (`booking.ts:40-44`); `Booking.endDate` "inclusively tính phí" (`schema.prisma:203`) | **CHỐT** khoảng đóng `[start, end]`, `end ≥ start`, tối thiểu 1 ngày; đổi câu chữ `ERR-USR-003` | CHỐT (đề xuất) |
| C5 | Cửa sổ khiếu nại & auto-RELEASE 48h | Q4 (86): 48h từ `Booking.returnedAt` | E-R4, BR-009-02, BR-009-10 `[CẦN XÁC NHẬN]`, BR-012-07 | Khiếu nại bị chặn khi `now − returnedAt ≥ 48h` (`claim-review.service.ts:105`); tự nhả khi `returnedAt ≤ now − 48h` và chưa có claim (`deposit-history.service.ts:79-84`) — **chỉ chạy khi chính user mở lịch sử cọc** | **GIỮ Q4.** Hai biên khớp nhau (đúng 48h: hết hạn khiếu nại **và** đủ điều kiện nhả). Cơ chế tại-lúc-đọc: **CÒN CHỜ QUYẾT ĐỊNH** (§3.4) | GIỮ + CÒN CHỜ |
| C6 | Ảnh tin đăng vs tệp bàn giao | Q7 (89): ≥1, ≤10 ảnh, URL hợp lệ; checklist theo danh mục | BR-002-01 (≥1 ảnh thực tế), BR-010-01/011-02 | Tin: chỉ **URL** (`photoUrls` 1–10, `/…` hoặc `http(s)://`, `item.ts:9-28`; form nhập URL, `CreateItemForm.tsx:51-71`). Bàn giao: **upload tệp** JPG/PNG ≤ 5 MB + kiểm magic-bytes (JPG/PNG, cho phép MIME rỗng/`application/octet-stream` theo #281) + `capturedAt` (`upload.service.ts:38-85`, `condition-report.ts:3-10`). **Lệch:** `updateItemSchema.photos` chỉ `min(1)`, URL chỉ `min(1)`, không `max(10)` (`item.ts:204-208,230-233`) | **GIỮ Q7.** **CHỐT** tách hai luồng; tin đăng **không bắt buộc** tải tệp (§4) | CHỐT (đề xuất) |
| C7 | Hủy trước `PICKED_UP` hoàn cọc | Q5 (87): hoàn 100% cọc HOLD | ADR-009; AC-008-01/02/03; BR-009-03/05/06; business-rules §3 mục 7 | `RELEASE` 100% `heldVnd`, nhả lịch `FREE`, hoàn voucher đã áp dụng (`booking.service.ts:658-682`) cho cả Renter lẫn Owner; ghi `eventKey=booking:{id}:cancel:release` | **GIỮ Q5 + ADR-009.** Code khớp | GIỮ |
| C8 | Hủy muộn ≤ 48h: cảnh báo & `ERR-USR-021` | Q5 (87): chỉ cảnh báo UI, `ERR-USR-021` còn pending | AC-008-03: cảnh báo **trước khi** xác nhận hủy, mã `ERR-USR-021`; spec §6: *"Chỉ 50% tiền thuê được hoàn"* | Catalog: *"Chính sách hoàn tiền cần được nhóm chốt"* + `pending` (`error-catalog.ts:23`) → không phát ra. UI: banner trước khi bấm chỉ cho `APPROVED` (`RenterBookingList.tsx:46-50,254-260`), **không có hộp xác nhận**; server trả `warning` sau khi đã hủy (`booking.service.ts:639-641`) | **GIỮ** `ERR-USR-021` ở trạng thái pending, không chặn 409. Hộp xác nhận trước khi hủy: **CÒN CHỜ QUYẾT ĐỊNH** (§5.2) | GIỮ + CÒN CHỜ |
| C9 | Tiền thuê hoàn khi Renter hủy | Q5 (87) fallback: "tiền thuê theo bậc thang" | AC-008-02/BR-008-02: >48h **100%**; ≤48h **50%**; sau giờ nhận **0%**; ADR-010: chỉ >48h 100% | `rentalRefundPolicyVnd`: Owner hủy → 100%; Renter `APPROVED` >48h → 100%; **mọi trường hợp khác = 0** (gồm ≤48h) (`booking.service.ts:631-637`) | **CÒN CHỜ QUYẾT ĐỊNH:** ≤48h = 50% (AC) hay 0 (code)? (§5.2) | CÒN CHỜ |
| C10 | Voucher Owner hủy | Q6 (88): chỉ strike + voucher, không phạt tiền | E-R5; BR-008-04; ADR-010 "Đề xuất triển khai; chờ nhóm và DB OWNER review" | `RentalVoucher` (10%, một lần, không hạn), áp dụng tự động theo thứ tự cũ nhất (`booking.repository.ts:121-130`), làm tròn xuống (`booking.service.ts:238-241`), hoàn lại khi từ chối/hủy (`:531-537`, `:676-682`) | **PHÊ CHUẨN ADR-010 kèm sửa** (§6) | CHỐT (đề xuất) |
| C11 | Phạt tiền Owner 10%/30% | Q6 (88): **không** thu | AC-008-07, BR-008-04, BR-007-05, BR-009-07 vẫn `[ĐỀ XUẤT]` | Không có phạt tiền; chỉ `AuditLog` strike (`booking.service.ts:734-744`) | **GIỮ Q6.** AC-008-07 vô hiệu | GIỮ |
| C12 | Admin hủy khẩn cấp | Không có dòng Q riêng | Spec US-008 §7: "ADMIN có quyền can thiệp hủy vì lý do an toàn sàn" (`specs:660`) | **Không có** API/service/UI Admin hủy booking (chỉ `reject` Owner, `cancel` Renter/Owner; Admin chỉ khóa user/ẩn tin/phân xử) | **CHỐT điều kiện** (§5.3); triển khai chờ duyệt | CÒN CHỜ (mã thông báo) |
| C13 | Ngưỡng 3 vi phạm / 30 ngày | — (chỉ ở `business-rules.md:188,197`) | E-R9; "Suspension (S3+)" | `PolicySetting.suspension_threshold` chỉ có ở seed (`src/db/seed.ts:62`); **không code nào đọc**. Strike chỉ là dòng `AuditLog` `owner.cancellation_strike`. `ACTIVE_BOOKING_STATUSES` hiện chặn khóa ở `DEPOSIT_HELD/APPROVED/PICKED_UP/RETURN_PENDING` (`admin-user.repository.ts:9-14`, `admin-user.service.ts:236-242`, `ERR-USR-024`), **bỏ sót `RETURNED`** và còn `RETURN_PENDING` là dead enum | **CHỐT** cách đếm + hoãn khóa (§5.4) | CHỐT (đề xuất) + CÒN CHỜ |
| C14 | Tài liệu lệch trạng thái | `backlog.md:83-96` ghi **đã chốt 30/11** | `business-rules.md:53,82,100,120,196,214-229` vẫn ghi `[ĐỀ XUẤT]` / "quyết định còn mở" cho Q1, Q3, Q5, Q6… | — | `backlog.md` §5 là nguồn sự thật. Đồng bộ `business-rules.md`/spec là việc docs riêng, **chưa làm ở PR này** | GHI NHẬN |

---

## 2. Danh mục quyết định, ví dụ đã duyệt và công việc chịu ảnh hưởng

> Mỗi ví dụ gồm: **người thực hiện · trạng thái ban đầu · hành động · kết quả · tác động**. Số tiền là VND (Int). "Task chịu ảnh hưởng" dùng mã task trong `backlog.md`; liên kết tới các issue Sprint 4 / E4-F2 cụ thể trên repo sẽ được đối chiếu và gắn bổ sung khi tổng hợp kế hoạch triển khai.

### D1 · Q1 — Giá thuê > 0, cọc 20–50% giá trị thay thế, ≤ trần (C1) · *Owner, Renter*

**Ví dụ D1-A (Owner, đăng tin hợp lệ).** Owner `O1` · chưa có tin · tạo tin "Sony A7" `replacementValueVnd = 12.345.678`, `pricePerDayVnd = 411.523`, `depositPercent = 33` · hệ thống chấp nhận (`33 ∈ [20, min(50, deposit_cap_percent=50)]`) · tin `ACTIVE`, `DepositPolicy.percent = 33` · lượt thuê 3 ngày sau đó có cọc `round(12.345.678×33/100) = round(4.074.073,74) = 4.074.074`, tiền thuê `3×411.523 = 1.234.569`.

**Ví dụ D1-B (Owner, từ chối).** `O1` nhập `depositPercent = 19` hoặc `51` → `ERR-USR-014`; nhập `pricePerDayVnd = 0` → `ERR-USR-006`; không tạo bản ghi nào.

**Ví dụ D1-C (Owner, lỗ hổng cần vá).** `O1` · tin có bậc giá `RateTier` · sửa tin gửi `rateTiers[0].pricePerDayVnd = 0` → hiện **được chấp nhận** (`item.ts:197`). Kết luận: phải trả `ERR-USR-006`.

**Quy tắc chốt:** làm tròn cọc = `Math.round` (nửa lên) tới đồng nguyên; tiền thuê = giá bậc × số ngày, không làm tròn. Trần `deposit_cap_percent` phải nằm trong `[20, 50]` (nếu Admin đặt ngoài dải thì bị từ chối khi lưu — chưa có màn hình sửa, nên hiện chỉ áp dụng cho seed).

- **Task chịu ảnh hưởng:** E1-F2-T1, E2-F1-T3, E2-F5-T1, E2-F5-T3, E1-F3 (sửa tin).
- **Code cần đổi sau duyệt:** `item.ts` (`min(0)` → `positive`), thêm kiểm tra `DepositPolicy` bắt buộc.

### D2 · Q3 — Không hết hạn 24h, không `EXPIRED`, không `NTF-004` (C2) · *Renter, Owner*

**Ví dụ D2-A.** Renter `R1` · booking `#101` `DEPOSIT_HELD` từ 15/12 · Owner không phản hồi 5 ngày · hệ thống **không làm gì** · booking vẫn `DEPOSIT_HELD`, lịch vẫn `BOOKED`, cọc vẫn HOLD · `R1` tự bấm hủy → `CANCELLED`, `RELEASE` 100%, lịch về `FREE` (đường D6).

- **Task chịu ảnh hưởng:** E2-F3-T3 (đã bỏ), E2-F5-T5. Không cần job nền nào.

### D3 · Múi giờ, ngày bắt đầu, ngày đầu/cuối, thuê trong ngày (C3, C4) · *Renter*

Xem §3.1–§3.2 (ví dụ D3-A…D3-C).

### D4 · Q4 — Khiếu nại và tự hoàn cọc đúng 48h sau `returnedAt` (C5) · *Owner, Renter, Admin*

Xem §3.3–§3.4 (ví dụ D4-A…D4-D).

### D5 · Q7 — Ảnh tin đăng (URL) ≠ tệp bằng chứng bàn giao (C6) · *Owner, Renter*

Xem §4 (ví dụ D5-A…D5-C).

### D6 · Q5 — Hủy trước `PICKED_UP`, hủy muộn ≤ 48h (C7, C8, C9) · *Renter, Owner*

Xem §5.1–§5.2 (ví dụ D6-A…D6-E).

### D7 · Admin hủy khẩn cấp và ngưỡng vi phạm (C12, C13) · *Admin, Owner*

Xem §5.3–§5.4 (ví dụ D7-A…D7-D).

### D8 · ADR-010 — Voucher 10% (C10, C11) · *Owner, Renter*

Xem §6 (ví dụ D8-A…D8-D).

---

## 3. Mục 2 — Q1, Q3, múi giờ, lượt thuê trong ngày, khiếu nại và tự hoàn cọc

### 3.1 Múi giờ Việt Nam (UTC+7)

**CHỐT (đề xuất):**

1. **Múi giờ nghiệp vụ = `Asia/Ho_Chi_Minh` (UTC+7, không có giờ mùa hè).** Mọi so sánh "hôm nay", "trước/sau ngày nhận", "còn ≤ 48h" tính theo múi giờ này.
2. **Lưu trữ giữ nguyên:** mọi cột thời điểm (`createdAt`, `returnedAt`, `DepositLedger.createdAt`, `AuditLog.createdAt`, `RentalVoucher.createdAt`, `redeemedAt`) là **instant UTC**; chỉ **hiển thị** đổi sang UTC+7. Cột `@db.Date` (`startDate`, `endDate`, `CalendarDay.date`) lưu **ngày dương lịch Việt Nam** dưới dạng `YYYY-MM-DD` (không quy đổi múi giờ).
3. **"Hôm nay" (VN)** = `floor((nowUtc + 7h) → ngày)`. `startDate ≥ hôm nay (VN)` hợp lệ; `startDate = hôm nay` hợp lệ (Q11); `< hôm nay` → `ERR-USR-002`.
4. **Mốc nhận đồ dự kiến** (không có giờ hẹn trong schema) = **00:00 UTC+7 của `startDate`** = `startDate − 1 ngày lúc 17:00Z`. Hiện code dùng 00:00Z = 07:00 UTC+7 (`booking.service.ts:630`, `RenterBookingList.tsx:48`) — lệch 7 giờ.

**Ví dụ D3-A (Renter, ngày bắt đầu quanh nửa đêm).** `R1` · "bây giờ" = `2026-12-17T20:30:00Z` = **18/12/2026 03:30 (UTC+7)** · gửi yêu cầu thuê `startDate = 2026-12-17` · **chốt:** hôm nay (VN) = 18/12 → `ERR-USR-002` · *hiện tại:* hôm nay (UTC) = 17/12 → **được nhận**, tạo booking cho một ngày VN đã qua · tác động: lịch bị chiếm ngày đã qua, kiểm thử/đối soát lệch; task C3 phải đổi `getTodayUtcDateString` → ngày VN.

**Ví dụ D3-B (Owner, khung ngày rảnh).** `O1` lúc 18/12/2026 06:00 (UTC+7) = `2026-12-17T23:00Z` nhập khung rảnh `2026-12-18 → 2026-12-20` · chốt: hợp lệ (đầu khung = hôm nay VN) · *hiện tại:* hợp lệ vì UTC-today = 17/12 ≤ 18/12 — kết quả cùng, nhưng khung `2026-12-17` cũng bị nhận (sai) · `CreateItemForm` mặc định "hôm nay" cũng phải dùng ngày VN.

**Ví dụ D3-C (Renter, thuê trong ngày + tính cả hai đầu).** `R1` · item bậc giá 1–∞ ngày 411.523/ngày · đặt `2026-12-20 → 2026-12-20` → `days = 1`, tiền thuê `411.523`, 1 dòng `CalendarDay`; đặt `2026-12-20 → 2026-12-22` → `days = 3` (tính cả ngày đầu **và** ngày cuối), 3 dòng `CalendarDay`, tiền thuê `1.234.569`. `endDate < startDate` → `ERR-USR-003`.

- **Task chịu ảnh hưởng:** E1-F2-T2, E1-F3-T1, E2-F1-T1, E2-F1-T4 (Q11), E2-F4-T2.
- **Tạm dừng:** mọi thay đổi code múi giờ cho tới khi §9 được ký (đổi neo 48h làm dịch kết quả E2-F4-T2).

### 3.2 Q1 và Q3 (giữ nguyên)

Giữ Q1 (xem D1) và Q3 (xem D2). Bổ sung cho Q3: `ERR-USR-015` tiếp tục `pending`; không thêm `NTF-004` vào CHECK `Notification.code`; mọi nơi tài liệu còn ghi "tự hủy sau 24h" (BR-005-04, BR-007-03, BR-009-04, AC-009-04) được đánh dấu **không áp dụng** khi đồng bộ docs.

### 3.3 Khiếu nại (Q4)

- **Mốc:** `Booking.returnedAt` do trigger DB ghi **một lần** khi `PICKED_UP → RETURNED` (instant UTC, không đổi sau đó; `schema.prisma:212`, `condition-report.service.ts:461`).
- **Hạn:** `deadline = returnedAt + claim_window_hours (48) giờ` (`getClaimWindowHours`, `claim-window.ts`).
- **Mở khiếu nại:** Renter/Owner liên quan được mở khi `now < deadline` và booking `RETURNED`, chưa có claim; `now ≥ deadline` → `ERR-USR-012` (`claim-review.service.ts:102-106`).
- **Xử lý:** chỉ Admin phân xử, bắt buộc lý do ≥ 10 ký tự sau `trim` (Q10, `ERR-USR-023`); tiền trừ `DEDUCT ≤ HOLD`, phần còn lại `RELEASE`, tổng `DEDUCT + RELEASE ≤ HOLD`; booking → `RESOLVED`; thông báo `NTF-011`.

### 3.4 Tự động hoàn cọc đúng 48h

- **Điều kiện:** booking `RETURNED`, `returnedAt ≤ now − 48h`, **không có** `DamageClaim` nào, sổ cọc còn nguyên (`held = depositVnd`, số dư = held).
- **Hành động (một transaction):** ghi `DepositLedger(RELEASE, amount = số dư, eventKey = booking:{id}:auto-release, createdById = null)`, chuyển `RETURNED → CLOSED`, ghi `AuditLog(action='ledger.auto_release', actorId=null)`, phát `NTF-009` cho Renter và Owner (`deposit-history.service.ts:17-63`).
- **Biên:** tại **đúng** `returnedAt + 48h`: khiếu nại bị từ chối **và** booking đủ điều kiện nhả — hai điều kiện loại trừ nhau, không có khoảng hở hay chồng lấn. Có claim `OPEN/UNDER_REVIEW` thì không tự nhả (BR-012-07).

**Ví dụ D4-A (Owner mở khiếu nại đúng hạn).** Owner `O1` · booking `#102` `RETURNED` lúc `returnedAt = 2026-12-17T03:00:00Z` (10:00 UTC+7), biên bản trả có mục `NOT_OK` · `O1` mở khiếu nại lúc `2026-12-19T02:59:59Z` (09:59:59 ngày 19/12) · được nhận (`now < deadline = 2026-12-19T03:00:00Z`) · claim `OPEN`, **không** auto-release · phát `NTF-010` cho Renter + Admin.

**Ví dụ D4-B (Owner trễ 1 giây).** Cùng booking, `O1` gửi lúc `2026-12-19T03:00:00Z` · `ERR-USR-012` · không tạo claim · booking đủ điều kiện nhả.

**Ví dụ D4-C (Renter, tự hoàn cọc).** `R1` · booking `#103` `RETURNED` lúc `returnedAt = 2026-12-17T03:00Z`, cọc HOLD `4.074.074`, không claim · `R1` mở trang "Lịch sử cọc" lúc `2026-12-19T03:00Z` · hệ thống ghi `RELEASE 4.074.074`, booking → `CLOSED`, `AuditLog ledger.auto_release` · cọc hoàn đủ; `NTF-009` gửi Renter và Owner.

**Ví dụ D4-D (Admin phân xử).** Admin `A1` · claim `#9` `UNDER_REVIEW`, HOLD `4.074.074` · `A1` quyết trừ 25% kèm lý do "Ống kính trầy theo ảnh PICKUP/RETURN" (≥ 10 ký tự) · `DEDUCT 1.018.518` (floor 25%) + `RELEASE 3.055.556`, tổng bằng HOLD; booking `RESOLVED`; `NTF-011` tới Owner + Renter; `AuditLog claim.resolve` có `actorId=A1`. (Làm tròn phần trừ do `claim-review.service` quyết; ví dụ minh họa quy tắc tổng = HOLD.)

> [!NOTE]
> Ví dụ D4-D chỉ minh họa quy tắc bảo toàn tổng; cách làm tròn chính xác của phần `DEDUCT` nằm ở US-012 đã hoàn thành, **không** thuộc phạm vi thay đổi của #277.

**CÒN CHỜ QUYẾT ĐỊNH (Q4-a) — kích hoạt tự hoàn cọc.** Hiện việc nhả chỉ chạy khi **chính Renter hoặc Owner** mở "Lịch sử cọc" (reconciliation-on-read; không có cron). Hệ quả: booking có thể ở `RETURNED` lâu hơn 48h nếu không ai mở trang, và `ledger.createdAt` trễ hơn hạn. Phương án: **(A) giữ nguyên** + ghi `dueAt` vào `AuditLog.detail` (đề xuất, không đổi schema); **(B)** thêm job định kỳ. · **Người duyệt:** P3/Quốc Anh (+ DB Owner nếu chọn B). Việc phụ thuộc: E2-F5-T4, E2-F5-T6, E3-F2-T2, E3-F3-T4.

---

## 4. Mục 3 — Ảnh tin đăng (URL) và tệp bằng chứng bàn giao (Q7)

| Tiêu chí | Ảnh tin đăng (`Item`) | Bằng chứng bàn giao (`ConditionReport`) |
| --- | --- | --- |
| Hình thức | **Đường dẫn URL** nhập tay (`photoUrls[]`) | **Tải tệp lên** `POST /api/uploads/condition-photos`, lưu đĩa, trả URL `/api/uploads/condition-photos/{uuid}.{jpg\|png}` |
| Bắt buộc tải tệp? | **KHÔNG** (CHỐT) — MVP không có kho ảnh cho tin đăng | **CÓ** (mỗi biên bản ≥ 1 ảnh) |
| Số lượng | **1–10** URL (`MAX_ITEM_PHOTOS=10`) | **1–10** ảnh/biên bản (`MIN/MAX_CONDITION_PHOTOS`) |
| Định dạng hợp lệ | Chuỗi bắt đầu `/` (đường dẫn trong site) hoặc `http://` / `https://`, không rỗng | Tệp **JPG/PNG**, ≤ **5 MB**, kiểm tra chữ ký nhị phân (magic-bytes) để xác định JPG/PNG (theo #281 / `condition-report.ts`: cho phép MIME rỗng `""` hoặc `application/octet-stream`; ảnh PNG đổi đuôi/MIME vẫn nhận đúng `image/png`, tệp giả chữ ký bị chặn); URL mục checklist phải qua `isValidConditionPhotoUrl` (≤ 2000 ký tự) |
| Dấu thời gian | Không | `capturedAt` bắt buộc, không quá **10 phút** trong tương lai |
| Checklist | Không | Theo **danh mục**: `ChecklistTemplateItem` (có `required`), snapshot `labelSnapshot/requiredSnapshot`; mục `NOT_OK` bắt buộc mô tả |
| Quyền | Công khai khi tin `ACTIVE` | Chỉ người trong lượt thuê + Admin; biên bản khóa chỉ-đọc sau xác nhận |

**CHỐT (đề xuất):**

1. Tin đăng **chỉ cần URL hợp lệ**, không bắt buộc upload; `Q7` "JPG/PNG" áp dụng cho **tệp tải lên**, không kiểm đuôi URL tin đăng.
2. URL ảnh tin đăng **không được trỏ vào** `/api/uploads/condition-photos/…` (kho bằng chứng bàn giao yêu cầu đăng nhập; trộn hai luồng làm lộ/hỏng ảnh khi quyền thay đổi). Hiện chưa có kiểm tra này.
3. Sửa tin (`updateItemSchema`) phải dùng **cùng** `photoUrlSchema` và `max(10)` như tạo tin (hiện chỉ `min(1)`).
4. `capturedAt` do trình duyệt gửi, chỉ kiểm độ lệch tương lai — chấp nhận là hạn chế của MVP (không phải bằng chứng pháp lý).

**Ví dụ D5-A (Owner, đăng tin 3 ảnh URL).** `O1` · form tạo tin · nhập 3 URL `https://…/a.jpg`, `/images/demo/b.png`, `https://…/c` · cả ba hợp lệ (không kiểm đuôi) · `ItemPhoto` 3 dòng · tin `ACTIVE`; không có bước tải tệp.

**Ví dụ D5-B (Owner, từ chối).** `O1` nhập 11 URL → form chặn; gọi API trực tiếp → `ERR-USR-005` ("Thông tin tin đăng"); nhập `ftp://x/y.jpg` → `ERR-USR-005` ("Ảnh thiết bị hợp lệ"); 0 URL → `ERR-USR-005` ("Ảnh thiết bị").

**Ví dụ D5-C (Renter, bàn giao).** `R1` · booking `#104` `APPROVED`, danh mục Máy ảnh có 5 mục checklist · tải 2 tệp (1 PNG 1,2 MB, 1 JPG 4,9 MB) rồi lập biên bản PICKUP, `capturedAt` = giờ hiện tại, có 1 mục `NOT_OK` kèm mô tả · được chấp nhận · `ConditionReport(PICKUP)`, booking → `PICKED_UP`; tệp 6 MB hoặc `.gif` → bị từ chối.

- **Task chịu ảnh hưởng:** E1-F2-T3, E3-F1-T1, E3-F1-T2, E3-F2-T1.
- **Code cần đổi sau duyệt:** `updateItemSchema`/`itemPhotoInputSchema`, chặn URL `/api/uploads/`.

---

## 5. Mục 4 — Hủy lượt thuê (Q5, Q6, Q9, Q10)

### 5.1 Hủy trước nhận đồ — hoàn toàn bộ cọc mô phỏng (GIỮ Q5, ADR-009)

- Trạng thái được hủy: `REQUESTED` / `DEPOSIT_HELD` / `APPROVED` (trước `PICKED_UP`). `PICKED_UP`, `RETURN_PENDING`, `RETURNED`, `CLOSED`, `DISPUTED`, `RESOLVED` → `ERR-USR-007` (đi đường trả đồ/khiếu nại).
- Mọi lần hủy hợp lệ: `Booking → CANCELLED` (không xóa vật lý, BR-008-03), nhả mọi `CalendarDay` về `FREE`, ghi `DepositLedger(RELEASE, = toàn bộ HOLD)` trong **cùng transaction**, hoàn voucher đã áp dụng, ghi `AuditLog`, phát thông báo. Không ghi `RELEASE` nếu HOLD = 0. **Không dùng `VOID`** cho luồng mới (ADR-009).
- Owner chỉ hủy được booking `APPROVED` của tin mình (`DEPOSIT_HELD` thì dùng "từ chối").
- Lý do hủy (`reason`) tùy chọn khi Renter hủy được lưu ở `AuditLog(action='booking.cancel_by_renter').detail.reason`, không thêm cột mới trên `Booking`.

**Ví dụ D6-A (Renter hủy khi chờ duyệt).** `R1` · booking `#105` `DEPOSIT_HELD`, HOLD `300.000`, 3 ngày lịch `BOOKED` · bấm "Hủy đơn" · `CANCELLED`; `DepositLedger RELEASE 300.000` (`booking:105:cancel:release`); 3 `CalendarDay → FREE`; `rentalRefundPolicyVnd = 0` (chưa thu tiền thuê); `AuditLog booking.cancel_by_renter` · `NTF-005` gửi Owner · task bị tác động: E2-F4-T2, E2-F5-T5.

**Ví dụ D6-B (Renter hủy >48h, đã duyệt).** `R1` · booking `#106` `APPROVED`, `startDate = 2026-12-25`, HOLD `4.074.074`, tiền thuê `1.234.569` · hủy lúc 20/12/2026 · `RELEASE 4.074.074`; `rentalRefundPolicyVnd = 1.234.569` (mô phỏng 100%) + `AuditLog booking.rent_refund_policy {simulated:true}` · `NTF-005` · không có tiền thật chuyển (chưa có PSP; ADR-010).

**Ví dụ D6-C (Owner hủy đã duyệt).** `O1` · booking `#107` `APPROVED` của `R2` · hủy kèm lý do · `CANCELLED`, `RELEASE` 100% HOLD, `rentalRefundPolicyVnd = totalVnd`, voucher 10% cấp cho `R2` (D8-A), `AuditLog booking.cancel_by_owner` + `owner.cancellation_strike` · `NTF-006` tới `R2` · **không** phạt tiền (Q6).

### 5.2 Hủy muộn ≤ 48h — chỉ cảnh báo giao diện; `ERR-USR-021` còn chờ

**GIỮ (Q5, 30/11/2026):** hủy ≤ 48h **không bị chặn**, cọc vẫn `RELEASE` 100%; chỉ hiện cảnh báo trên giao diện. **`ERR-USR-021` giữ nguyên trạng thái `pending`** — không trả 409, không dùng ở runtime. Điều kiện "≤ 48h" tính tại thời điểm bấm hủy: `mốc nhận đồ (§3.1) − now ≤ 48h`, gồm cả trường hợp đã quá mốc nhưng chưa `PICKED_UP`.

**CÒN CHỜ QUYẾT ĐỊNH (Q5-b) — tiền thuê mô phỏng khi Renter hủy `APPROVED` ≤ 48h.**

| Phương án | `rentalRefundPolicyVnd` (tổng thuê `1.000.000`) | Căn cứ | Hệ quả |
| --- | --- | --- | --- |
| **A. 50%** | `500.000` (làm tròn xuống) | AC-008-03, BR-008-02, AC-009-06 (benchmark Getaround) | Cần sửa code (`booking.service.ts:631-637`), test, thông báo; ghi `AuditLog percent:50` |
| **B. 0 (hiện tại)** | `0` | Code hiện hành (không có nhánh ≤ 48h) | Lệch AC-008-03; UI không nói gì về tiền thuê → dễ gây hiểu nhầm |
| Sau mốc nhận đồ, chưa `PICKED_UP` | `0` (đề xuất theo BR-008-02: "sau giờ nhận 0%") | BR-008-02 | Chỉ áp dụng nếu chọn A |

- **Đề xuất:** **A (50%)** vì AC-008-03 và AC-009-06 đã mô tả rõ và tiền chỉ là con số mô phỏng, không rủi ro tài chính. **Bắt buộc xác nhận trước khi hủy** (hộp thoại nêu rõ: cọc hoàn 100%, tiền thuê hoàn 50%, mã cảnh báo `ERR-USR-021` hiển thị ở UI nhưng không phải lỗi HTTP) — hiện UI chỉ có banner và cảnh báo **sau** khi đã hủy.
- **Người duyệt:** P3/Quốc Anh; nhóm chịu ảnh hưởng: Renter-UX, người giữ E2-F4-T2; nếu chọn A thì cả cặp kiểm tra chéo P2 Hoàng/Bảo (đối chiếu số liệu).
- **Khi chưa duyệt:** giữ nguyên hành vi hiện tại (B); **không** sửa `rentalRefundPolicyVnd`; **không** đổi thông điệp `ERR-USR-021`.

**Ví dụ D6-D (Renter hủy muộn, theo phương án đề xuất A).** `R1` · booking `#108` `APPROVED`, `startDate = 2026-12-20` (mốc nhận **2026-12-19T17:00Z**), tổng thuê `1.000.000`, HOLD `300.000` · bấm hủy lúc `2026-12-18T17:00:00Z` (19/12 00:00 UTC+7) — đúng 24h trước mốc → ≤ 48h · UI hiện cảnh báo và yêu cầu xác nhận · sau xác nhận: `RELEASE 300.000`; `rentalRefundPolicyVnd = 500.000` (mô phỏng 50%); `AuditLog booking.cancel_by_renter {within48h:true}` · `NTF-005`.

**Ví dụ D6-E (biên 48h, hiện tại vs chốt).** Cùng booking `#108`, hủy lúc `2026-12-17T16:59:59Z` (17/12 23:59:59 UTC+7): theo mốc chốt `00:00 UTC+7` còn 48h + 1s → **>48h**, hoàn 100% tiền thuê; theo code hiện tại (mốc 00:00Z = 07:00 UTC+7) còn 55h → >48h. Hủy lúc `2026-12-17T17:00:00Z`: chốt → **≤ 48h** (biên đóng); code hiện tại → vẫn >48h tới `2026-12-18T00:00Z`. Hai cách chênh 7 giờ nên **đổi múi giờ làm đổi kết quả** — phải duyệt cùng §3.1.

### 5.3 Quản trị viên hủy khẩn cấp (CHỐT điều kiện, chưa triển khai)

Hiện **không có** chức năng này. Điều kiện đề xuất:

1. **Quyền:** chỉ `ADMIN` đang `isActive`; không hủy booking mà chính Admin là bên liên quan (Admin không là Renter/Owner).
2. **Trạng thái:** chỉ `DEPOSIT_HELD` hoặc `APPROVED` (trước `PICKED_UP`). `PICKED_UP`/`RETURN_PENDING` → `ERR-USR-007`; xử lý qua trả đồ/claim.
3. **Lý do an toàn bắt buộc:** thuộc một trong — (a) tin/thiết bị bị báo nguy hiểm, (b) tài khoản Owner/Renter bị khóa hoặc đang chờ khóa (§5.4), (c) gian lận được xác minh, (d) yêu cầu pháp lý. Văn bản lý do ≥ 10 ký tự sau `trim`, thiếu → `ERR-USR-023` (Q10).
4. **Hệ quả tài chính (mô phỏng):** `RELEASE` 100% HOLD; hoàn voucher đã áp dụng cho booking; `rentalRefundPolicyVnd = 0` nếu hủy ở `DEPOSIT_HELD` (chưa thu tiền thuê, khớp D6-A) và `= 100% tổng thuê` nếu hủy ở `APPROVED` (không phải lỗi của Renter); nhả lịch `FREE`. *Ghi chú phạm vi:* việc Admin hủy khẩn cấp chỉ áp dụng cho `APPROVED` hay cả `DEPOSIT_HELD` theo #295 bước 3 **còn chờ P3/Quốc Anh chốt** nếu chưa có kết luận.
5. **Trách nhiệm:** mặc định **không** strike Owner và **không** cấp voucher; chỉ khi Admin chọn `faultParty = OWNER` thì áp dụng như Owner hủy (strike + voucher 10%).
6. **Ghi vết:** `AuditLog(action='booking.cancel_by_admin', actorId=Admin, entity='Booking', detail={reason, safetyCategory, faultParty, previousStatus, releasedDepositVnd, rentalRefundPolicyVnd, voucherId?})`.

**CÒN CHỜ QUYẾT ĐỊNH (Q-A1):** (i) mã thông báo cho hai bên — `Notification.code` có CHECK SQL chỉ nhận `NTF-001..003, 005..013`; dùng lại `NTF-005`/`NTF-006` hay thêm mã mới (cần migration) → **DB Owner + P3/Quốc Anh**; (ii) có thêm tham số `faultParty` hay không. Đến khi duyệt, **không** triển khai API này.

**Ví dụ D7-A (Admin hủy khẩn cấp).** Admin `A1` · booking `#109` `APPROVED` của `R3` trên tin của `O2`; tin bị báo thiết bị lỗi điện nguy hiểm, đã xác minh · `A1` hủy với lý do "Thiết bị lỗi pin, nguy cơ cháy, xác minh qua ảnh người dùng" · `CANCELLED`; `RELEASE` 100% HOLD; lịch `FREE`; `rentalRefundPolicyVnd = totalVnd`; `AuditLog booking.cancel_by_admin` · không strike (`faultParty` không phải Owner) · thông báo cho `R3` và `O2` (mã chờ duyệt Q-A1).

**Ví dụ D7-B (Admin bị chặn).** `A1` thử hủy booking `PICKED_UP` · `ERR-USR-007`; không đổi gì. `A1` bỏ trống lý do → `ERR-USR-023`.

### 5.4 Ngưỡng 3 lần vi phạm của Owner trong 30 ngày và hoãn khóa

**Định nghĩa "lần vi phạm" (CHỐT, đề xuất):** mỗi lần Owner hủy thành công một booking `APPROVED` ⇒ **1 strike** = 1 dòng `AuditLog(action='owner.cancellation_strike', entity='User', entityId=<ownerId>, detail.bookingId)` (đã có ở `booking.service.ts:734-744`). Từ chối khi `DEPOSIT_HELD` **không** là vi phạm (BR-007-05). Admin hủy khẩn cấp chỉ tính khi `faultParty = OWNER`.

**Cách đếm:** `COUNT(strike)` với `createdAt ∈ (now − 30 ngày, now]` (cửa sổ trượt 30×24h, instant UTC, không phụ thuộc múi giờ). **Chạm ngưỡng** khi `COUNT ≥ PolicySetting.suspension_threshold` (3 theo `business-rules.md:197`; đọc từ DB, không hard-code).

**Khi chạm ngưỡng (CHỐT):** hệ thống **không tự khóa**. Nó ghi `AuditLog(action='owner.suspension_review_required', entity='User', detail={threshold, windowDays:30, strikeBookingIds[]})` (một lần cho mỗi lần vượt ngưỡng) và hiển thị cờ cho Admin. **Admin** quyết định khóa (E-R9), kèm lý do ≥ 10 ký tự.

**Hoãn khóa cho đến khi an toàn:** giữ nguyên Q9-A và `ERR-USR-024` — tập trạng thái chặn khóa **đề xuất cho các task sau** phải bao gồm `DEPOSIT_HELD`, `APPROVED`, `PICKED_UP` **và `RETURNED` khi chưa đối soát/nhả cọc xong hoặc còn `DamageClaim` ở `OPEN` / `UNDER_REVIEW`** (cả vai Owner lẫn Renter). Lưu ý: hiện code `admin-user.repository.ts` (`ACTIVE_BOOKING_STATUSES`) đang **bỏ sót `RETURNED`** và còn chứa `RETURN_PENDING` (dead enum chưa có luồng chuyển tới). Quy trình: (1) booking trước nhận đồ (`DEPOSIT_HELD`/`APPROVED`) → Admin có thể hủy khẩn cấp (§5.3, lý do (b)) hoặc để Owner/Renter hủy; (2) booking `PICKED_UP`, hoặc `RETURNED` chưa nhả cọc xong / còn `DamageClaim` ở `OPEN` hoặc `UNDER_REVIEW` → **chờ** trả đồ, hết cửa sổ 48h và phân xử xong; (3) sau khi không còn booking hoạt động/chưa tất toán mới khóa. Trong thời gian hoãn, cờ `suspension_review_required` vẫn treo.

**CÒN CHỜ QUYẾT ĐỊNH (Q-A2):** trong thời gian hoãn, có chặn **booking mới** vào tin của Owner đó không? Hiện Admin **không thể** ẩn tin khi còn booking (`ERR-USR-020`), nên không có cơ chế chặn nhận booking mới. · **Người duyệt:** P3/Quốc Anh. Việc phụ thuộc: E3-F4-T1, E3-F4-T2.

**Ví dụ D7-C (Owner chạm ngưỡng).** `O3` hủy booking `APPROVED` ngày 01/12, 10/12 và 17/12/2026 → 3 strike trong 16 ngày · lần thứ 3 (17/12) · `COUNT = 3 ≥ 3` · `AuditLog owner.suspension_review_required`; **tài khoản vẫn `ACTIVE`**; Admin thấy cờ.

**Ví dụ D7-D (hoãn khóa).** Admin `A1` muốn khóa `O3` nhưng `O3` còn booking `#111 PICKED_UP` · khóa → `ERR-USR-024` · `A1` hủy khẩn cấp `#112 APPROVED` còn lại, chờ `#111` trả xong và qua 48h · sau đó khóa `O3` với lý do ≥ 10 ký tự → `user.lock`, `NTF-012`. *Nếu* 01/12 rơi ngoài cửa sổ (xem lại ngày 31/12/2026 trở đi), `COUNT` giảm xuống 2 và cờ không còn.

---

## 6. Mục 5 — ADR-010: Voucher 10% khi Owner hủy

**Kết luận: PHÊ CHUẨN có sửa đổi** (hiệu lực khi §9 được ký; ADR-010 chỉ đổi trạng thái sang "Chấp nhận" sau khi P3/Quốc Anh **và** DB Owner ký — không đổi ở PR này).

| Điều khoản | Nội dung chốt |
| --- | --- |
| Điều kiện cấp | Owner hủy thành công booking `APPROVED` ⇒ **đúng 1** voucher cho Renter của booking đó (`RentalVoucher.sourceBookingId` UNIQUE) |
| Mức giảm | **10%** (E-R5 đã nêu 10% — ADR-010 bỏ ghi chú "lấy từ ví dụ"), lưu `discountPercent` |
| Làm tròn | `discount = floor(totalVndTrướcGiảm × 10 / 100)` — **xuống đến đồng nguyên**; áp trên **tiền thuê**, không giảm cọc |
| Hạn dùng | **Không hết hạn** |
| Áp dụng | **Tự động**, **một lần**, cho yêu cầu thuê kế tiếp của chính Renter; nhiều voucher → dùng cái **cũ nhất** (`createdAt, id`); mỗi booking dùng tối đa 1 voucher; **không cộng dồn** |
| Voucher giảm 0 đồng | Nếu `discount = 0` thì **không tiêu thụ** voucher |
| Hoàn lại | Booking dùng voucher bị **Owner từ chối** hoặc **bị hủy trước `PICKED_UP`** (Renter/Owner/Admin) ⇒ voucher mở lại (`redeemedBookingId = null`) |
| Không chuyển nhượng | Voucher gắn `recipientId`; không đổi chủ |
| Tiền mặt | **Không phạt tiền** Owner (Q6); chỉ strike (§5.4) + voucher |
| Hoàn tiền thuê | Là con số mô phỏng `rentalRefundPolicyVnd`, **không** phải tiền đã hoàn (không có PSP) |

Phần **sửa ADR-010** (đề xuất bản chữ, chưa áp dụng): bỏ câu "Mức 10% lấy từ ví dụ trong mô tả task"; thêm điều khoản "voucher giảm 0 đ không bị tiêu thụ" và "voucher tiêu thụ cũ nhất trước"; thêm "Admin hủy khẩn cấp hoàn voucher"; ghi rõ phạm vi 50%/0 của §5.2 **khi đã chốt**. Code hiện **đã khớp** các điều khoản trên (`booking.service.ts:234-264, 531-537, 676-682, 706-733`; `booking.repository.ts:121-155`). Cơ chế "tự động áp dụng voucher cũ nhất" là mặc định hiện hành theo ADR-010; khi làm E4-F10 (#266, #314–#316, sau P0) sẽ mở rộng cho Renter chọn voucher theo #314.

**Ví dụ D8-A (Owner hủy → Renter nhận voucher).** `O1` · booking `#113` `APPROVED` của `R2`, tiền thuê `1.234.569` · hủy · `RentalVoucher` mới: `code=GL-…`, `recipientId=R2`, `sourceBookingId=113`, `discountPercent=10`, `redeemedBookingId=null` · `NTF-006` tới `R2`; `O1` có 1 strike.

**Ví dụ D8-B (Renter dùng voucher, làm tròn xuống).** `R2` · có voucher của D8-A · gửi yêu cầu thuê mới tổng `1.234.569` · tự áp dụng: `floor(1.234.569×10/100) = floor(123.456,9) = 123.456`; `totalVnd = 1.111.113`; cọc **không đổi** (`4.074.074`) · `RentalVoucher.redeemedBookingId = booking mới`, `redeemedAt` được ghi; `AuditLog booking.create` có `totalVndBeforeVoucher`, `voucherDiscountVnd`.

**Ví dụ D8-C (hoàn voucher khi bị từ chối).** `O4` từ chối booking của `R2` ở D8-B · `CANCELLED`, `RELEASE` 100% cọc, voucher mở lại (`redeemedBookingId=null`), `NTF-003` · `R2` dùng lại cho lượt sau.

**Ví dụ D8-D (hoàn voucher khi Renter hủy).** `R2` hủy chính booking ở D8-B khi `APPROVED` (>48h) · `RELEASE` 100% cọc, `rentalRefundPolicyVnd` theo §5.2, voucher mở lại · **không** cấp voucher mới (không phải Owner hủy).

- **Task chịu ảnh hưởng:** E2-F4-T3, E2-F1-T3 (snapshot giá), E2-F5-T1/T3.

---

## 7. Dữ liệu dự kiến trong PostgreSQL

> [!NOTE]
> **Không đổi schema ở #277.** Mọi thứ dưới đây dùng cột/bảng đã có ở `prisma/schema.prisma`, trừ mục "Đề xuất cho DB Owner".

### 7.1 `Booking` (`schema.prisma:198-229`)

| Cột | Vai trò trong chính sách |
| --- | --- |
| `status` | `DEPOSIT_HELD → APPROVED → PICKED_UP → …`; hủy → `CANCELLED` (không xóa dòng) |
| `startDate`, `endDate` (`@db.Date`) | Ngày dương lịch VN, khoảng đóng, tính phí cả hai đầu |
| `totalVnd` | Tiền thuê **sau** giảm voucher (snapshot) |
| `depositVnd` | Cọc snapshot lúc đặt |
| `voucherDiscountVnd`, `appliedVoucherId` | Snapshot giảm giá + voucher đã áp dụng |
| `rentalRefundPolicyVnd` | Tiền thuê đủ điều kiện hoàn — **mô phỏng**, mặc định 0 |
| `returnedAt` | UTC, trigger ghi một lần; mốc 48h |

### 7.2 `DepositLedger` (`schema.prisma:304-319`) — append-only, `UNIQUE(bookingId, eventKey, type)`

| Kịch bản | `type` | `amountVnd` | `eventKey` | `createdById` |
| --- | --- | --- | --- | --- |
| Đặt thuê | `DEPOSIT_HELD` | cọc | `booking:{id}:hold` | Renter |
| Owner từ chối | `RELEASE` | = HOLD | `booking:{id}:reject:release` | Owner |
| Hủy trước nhận (Renter/Owner) | `RELEASE` | = HOLD | `booking:{id}:cancel:release` | người hủy |
| Admin hủy khẩn cấp *(đề xuất)* | `RELEASE` | = HOLD | `booking:{id}:cancel:release` | Admin |
| Tự hoàn sau 48h | `RELEASE` | số dư | `booking:{id}:auto-release` | `NULL` (hệ thống) |
| Phân xử | `DEDUCT` + `RELEASE` | `P%×HOLD` + phần còn lại | theo US-012 | Admin |

Bất biến: `DEPOSIT_HELD − RELEASE − DEDUCT − VOID ≥ 0`; không UPDATE/DELETE; không ghi dòng amount 0.

### 7.3 `RentalVoucher` (`schema.prisma:231-247`)

`code` (UNIQUE), `recipientId`, `sourceBookingId` (UNIQUE — mỗi booking bị Owner hủy tối đa 1 voucher), `discountPercent = 10`, `redeemedBookingId` (UNIQUE, null = chưa dùng), `redeemedAt`, `createdAt`. Không có cột hết hạn (đúng chính sách). Tra cứu "voucher chưa dùng cũ nhất" dùng index `(recipientId, redeemedBookingId, createdAt)`.

### 7.4 Lần vi phạm (strike) — dùng `AuditLog`, không có bảng riêng

| Dữ liệu | `action` | `entity / entityId` | `detail` (JSON) |
| --- | --- | --- | --- |
| Strike (đã có) | `owner.cancellation_strike` | `User / ownerId` | `bookingId, itemId, reason` |
| Cờ xem xét khóa *(đề xuất)* | `owner.suspension_review_required` | `User / ownerId` | `threshold, windowDays, strikeBookingIds[]` |
| Khóa/mở khóa (đã có) | `user.lock` / `user.unlock` | `User / targetId` | `reason, previousStatus, nextStatus` |

### 7.5 `AuditLog` (`schema.prisma:342-354`) — append-only

Hành động liên quan chính sách: `booking.create`, `booking.approve`, `booking.reject`, `booking.cancel_by_renter` (lưu `detail.reason` tùy chọn khi Renter hủy, không thêm cột mới trên `Booking`), `booking.cancel_by_owner`, `booking.cancel_by_admin` *(đề xuất)*, `booking.rent_refund_policy` (`simulated:true`, có `percent`), `owner.cancellation_strike`, `ledger.auto_release` (`actorId = NULL`), `user.lock`, `user.unlock`, `claim.resolve`.

### 7.6 Đề xuất cho DB Owner (chưa thực hiện, cần duyệt — xem §8)

1. **Index** hỗ trợ đếm strike: `AuditLog(entity, entityId, action, createdAt)` (hiện chỉ có `(entity, entityId)`). Có thể bỏ nếu quy mô demo nhỏ.
2. **Ràng buộc trên `RentalVoucher`:** `discountPercent BETWEEN 1 AND 100` và `redeemedAt IS NOT NULL ⇔ redeemedBookingId IS NOT NULL` — `20261214000000_protect_booking_voucher_snapshots/migration.sql` hiện chỉ khóa bất biến các cột snapshot trên `Booking`, chưa có `CHECK discountPercent BETWEEN 1 AND 100` hay `redeemedAt IS NOT NULL <=> redeemedBookingId IS NOT NULL` trên `RentalVoucher`.
3. **`Item` luôn có `DepositPolicy`** (hiện quan hệ 1–0..1; thiếu → cọc 0): ràng buộc ở service hoặc migration dữ liệu.
4. **Mã thông báo** cho Admin hủy khẩn cấp: nếu dùng mã mới thì mở rộng CHECK `Notification.code`.
5. Cân nhắc cột `cancelledAt/cancelledById/cancelledByRole` trên `Booking` (hiện chỉ suy ra từ `AuditLog`) — **CÒN CHỜ QUYẾT ĐỊNH, khuyến nghị không làm** trong 6 tuần.

---

## 8. Mục 6 — Nhóm chịu ảnh hưởng, điểm DB Owner cần duyệt, việc cần tạm dừng

### 8.1 Nhóm chịu ảnh hưởng cần phê duyệt

| Nhóm | Quyết định liên quan | Cần duyệt |
| --- | --- | --- |
| Renter-UX / người giữ UI đặt & hủy (E2-F1, E2-F4-T2) | D3 múi giờ, §5.2 hộp xác nhận hủy muộn, mức hoàn 50%/0 | ☐ |
| Owner-UX / quản lý tin (E1-F2, E1-F3) | D1 giá > 0 khi sửa tin, D5 ảnh URL, giới hạn ảnh | ☐ |
| Ví cọc/đối soát (E2-F5, E3-F2/F3) | D4 tự hoàn 48h (Q4-a), RELEASE khi hủy | ☐ |
| Admin/Quản trị (E3-F4) | §5.3 Admin hủy khẩn cấp, §5.4 ngưỡng 3/30 ngày, hoãn khóa | ☐ |
| Thông báo (E2-F2) | Mã thông báo cho Admin hủy khẩn cấp | ☐ |
| QA/kiểm thử (E4-F2 tiếp theo) | Mọi mốc 48h/biên/làm tròn dùng làm test case | ☐ |

### 8.2 Điểm cần **người phụ trách DB** duyệt

1. `RentalVoucher` model + `Booking` snapshot (`rentalRefundPolicyVnd`, `voucherDiscountVnd`, `appliedVoucherId`) — **bắt buộc** theo ADR-010 trước khi đổi ADR sang "Chấp nhận" (migrations `20261210000000…` và `20261214000000…`).
2. Quy ước ngày `@db.Date` = ngày VN (§3.1) — không đổi dữ liệu nhưng đổi cách ghi; kiểm tra dữ liệu seed/demo.
3. §7.6 mục 1–5 (index, CHECK, `DepositPolicy` bắt buộc, `Notification.code`, cột hủy).
4. Cơ chế kích hoạt tự hoàn (Q4-a) nếu chọn job định kỳ.

### 8.3 Việc phụ thuộc cần **tạm dừng** tới khi có phê duyệt

| Việc | Chờ quyết định | Trạng thái |
| --- | --- | --- |
| Đổi `getTodayUtcDateString`, neo 48h, `CreateItemForm`, `isWithin48Hours` sang UTC+7 | §3.1 | ⏸ Tạm dừng |
| Sửa `rentalRefundPolicyVnd` cho hủy ≤ 48h; hộp xác nhận hủy muộn; đổi nội dung `ERR-USR-021` | §5.2 (Q5-b) | ⏸ Tạm dừng |
| Triển khai API/UI Admin hủy khẩn cấp (`booking.cancel_by_admin`) | §5.3 (Q-A1) | ⏸ Tạm dừng |
| Đếm strike/`suspension_review_required`, chặn booking mới trong thời gian hoãn khóa | §5.4 (Q-A2) | ⏸ Tạm dừng |
| Review hồi tố 2 migration voucher đã merge (`20261210…`, `20261214…`) & phê duyệt chuyển trạng thái ADR-010 sang "Chấp nhận" | §6 + DB Owner | ⏸ Tạm dừng |
| Job định kỳ tự hoàn cọc / ghi `dueAt` | §3.4 (Q4-a) | ⏸ Tạm dừng |
| Đổi `ERR-USR-003` (câu chữ "phải sau"), `ERR-USR-006` phạm vi sửa tin, `updateItemSchema` ảnh/giá | §1 C1, C4, C6 | ⏸ Tạm dừng (cần đồng bộ `api-contract.md`) |
| **Không bị chặn:** giữ nguyên Q1/Q3/Q4/Q5(≥ hoàn cọc)/Q6/Q7; code hủy trước nhận, voucher, auto-release 48h đang khớp | — | ▶ Tiếp tục |

### 8.4 Danh sách **CÒN CHỜ QUYẾT ĐỊNH**

| Mã | Nội dung | Người cần duyệt |
| --- | --- | --- |
| Q5-b | Tiền thuê mô phỏng khi Renter hủy `APPROVED` ≤ 48h: 50% (AC-008-03, đề xuất) hay 0 (hiện tại) và bắt buộc hộp xác nhận | P3/Quốc Anh; P2 Hoàng/Bảo (kiểm tra chéo) |
| Q5-c | `ERR-USR-021` tiếp tục `pending` (không dùng 409) — xác nhận lần cuối nội dung cảnh báo UI | P3/Quốc Anh |
| Q-A1 | Admin hủy khẩn cấp: mã thông báo, tham số `faultParty` | P3/Quốc Anh + DB Owner |
| Q-A2 | Chặn booking mới của Owner trong thời gian hoãn khóa | P3/Quốc Anh |
| Q4-a | Cách kích hoạt tự hoàn cọc (đọc-khi-xem vs job) | P3/Quốc Anh (+ DB Owner nếu job) |
| ADR-010 | Phê chuẩn điều khoản §6 và đổi trạng thái ADR | P3/Quốc Anh + DB Owner |
| DB-1…5 | §7.6 | DB Owner |

---

## 9. Người duyệt và điều kiện nghiệm thu

**Ngày lập:** 17/12/2026.

| Vai trò | Người | Trạng thái | Ngày duyệt | Ghi chú |
| --- | --- | --- | --- | --- |
| Phụ trách chính (P3) | **Quốc Anh** | ☐ **Chờ duyệt** | — | Duyệt toàn bộ §3–§6 |
| Người phụ trách cơ sở dữ liệu (DB Owner) | Chờ nhóm xác nhận DB Owner | ☐ **Chờ duyệt** | — | §6 (ADR-010), §7, §8.2 |
| Nhóm chịu ảnh hưởng | Các nhóm ở §8.1 | ☐ **Chờ duyệt** | — | Xác nhận không xung đột kế hoạch task |
| Kiểm tra chéo P2 | **Hoàng / Bảo** | ☐ **Chờ duyệt** | — | Đối chiếu số liệu ví dụ và biên 48h |

Đối chiếu điều kiện nghiệm thu #277:

| Điều kiện | Nơi đáp ứng |
| --- | --- |
| Bảng đối chiếu backlog:81-96 ↔ AC ↔ ADR ↔ code/UI | §1 (C1–C14) |
| Ví dụ (người thực hiện, trạng thái đầu, hành động, kết quả, tác động) + liên kết task | §2–§6 (D1…D8), mỗi mục có "Task chịu ảnh hưởng" |
| Q1, Q3, UTC+7, ngày đầu/cuối, khiếu nại, tự hoàn 48h | §3 |
| Q7 URL ≠ tệp bằng chứng, 1–10 ảnh, checklist theo danh mục | §4 |
| Q5, Q6, Admin hủy khẩn cấp, ngưỡng 3/30 ngày, hoãn khóa | §5 |
| ADR-010 | §6 |
| Nhóm duyệt, DB Owner, việc tạm dừng | §8 |
| Ví dụ cả **Renter, Owner, Admin** | Renter: D3-A/C, D4-C, D5-C, D6-A/B/D/E, D8-B/D · Owner: D1-A/B/C, D3-B, D4-A/B, D5-A/B, D6-C, D8-A · Admin: D4-D, D7-A/B/C/D |
| Dữ liệu PostgreSQL: `Booking`, `DepositLedger`, `RentalVoucher`, vi phạm, `AuditLog` | §7.1–§7.5 |
| Mỗi mâu thuẫn có kết luận hoặc "CÒN CHỜ QUYẾT ĐỊNH" + người duyệt | §1 cột "Kết luận / Trạng thái" và §8.4 |
