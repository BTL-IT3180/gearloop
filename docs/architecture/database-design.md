# GearLoop — Mô hình dữ liệu

**Diagrams:** [Index](./diagrams/README.md) · [Identity and catalog ERD](./diagrams/erd-identity-catalog.svg) · [Rental transaction ERD](./diagrams/erd-rental-transaction.svg) · [Handover and administration ERD](./diagrams/erd-handover-administration.svg).

Tài liệu mô tả **24 bảng** (mốc `v1.0.0` có 19 bảng; bổ sung `ConditionPhotoUpload` ở migration `20261217000000_add_condition_photo_uploads`, `PickupPoint` và `ItemPickupPoint` ở migration `20261219000000_add_pickup_points`, `SavedSearchAlert` và `SavedSearchAlertDelivery` ở migration `20261219120000_add_saved_search_alerts`), các cột nghiệp vụ chính, quan hệ giữa các bảng và
vòng đời dữ liệu. Danh sách field đầy đủ nằm trong schema Prisma.

`prisma/schema.prisma` là nguồn đối chiếu cấu trúc model, field, enum và quan hệ.
Các migration trong `prisma/migrations/` bổ sung CHECK, trigger và partial unique
index không biểu diễn đầy đủ bằng Prisma. Khi các nguồn này thay đổi, tài liệu
phải cập nhật theo (quy tắc trong `AGENTS.md`).

Schema hiện không dùng `@@map`/`@map`: tên bảng PostgreSQL giữ nguyên tên model
(ví dụ `User`, `CalendarDay`), tên cột giữ nguyên tên field (`bookingId`).
Khi viết SQL phải đặt tên có chữ hoa trong dấu nháy kép, ví dụ
`SELECT "bookingId" FROM "CalendarDay"`. Các khối `UNIQUE (...)` dưới đây
là trích đoạn ràng buộc, không phải câu lệnh SQL độc lập.

Xem thêm: [product-overview.md](../requirements/product-overview.md) · [api-contract.md](./api-contract.md) · [adrs/](./adrs/)

Tên gọi nghiệp vụ và schema dùng thống nhất: **Owner** (chủ thiết bị, role
`OWNER`) và **Renter** (người thuê, role `RENTER`). Enum `Role` gồm `ADMIN`,
`OWNER`, `RENTER`; thiết bị dùng `Item.ownerId`, booking dùng `Booking.renterId`.
Migration đầu tiên tạo trực tiếp role và cột theo các tên này; không có migration
rename riêng. DB đã áp dụng lịch sử cũ cần DB OWNER xử lý trước khi dùng bản mới.

---

## 1. Bức tranh tổng thể

GearLoop có **24 bảng** (mốc `v1.0.0`: 19 bảng), chia 4 nhóm:

| Nhóm | Bảng | Bản chất |
| --- | --- | --- |
| **Con người** | `User`, `RevokedAuthSession` | Tài khoản, vai trò và các phiên đã thu hồi |
| **Danh mục** (ít đổi) | `Category`, `ChecklistTemplateItem`, `PolicySetting`, `PickupPoint` | Cấu hình vận hành và danh mục điểm nhận đồ công khai do Admin quản lý |
| **Tài sản** (nền kinh tế của app) | `Item`, `ItemPhoto`, `ItemPickupPoint`, `RateTier`, `DepositPolicy`, `CalendarDay` | Thiết bị, điểm nhận đồ gắn tin, giá theo ngày, % cọc, lịch ngày |
| **Giao dịch** (đổi liên tục) | `Booking`, `RentalVoucher`, `ConditionReport`, `ConditionPhotoUpload`, `ConditionReportEntry`, `DamageClaim`, `DepositLedger`, `Review`, `AuditLog`, `Notification`, `SavedSearchAlert`, `SavedSearchAlertDelivery` | Lượt thuê, voucher một lần, biên bản & ảnh chứng cứ, vòng đời, sổ cọc và cảnh báo tìm kiếm riêng tư (US-014) |

Hiểu nhanh bằng một câu:

> Một **Chủ thiết bị** đăng một **Item** thuộc một **Category**, kèm bảng giá
> theo ngày và % cọc. Lịch cho thuê được biểu diễn bằng **CalendarDay** — mỗi
> ngày một dòng. **Renter** đặt một **Booking** chiếm các dòng lịch đó và cọc
> được ghi vào **DepositLedger**. Hai **ConditionReport** (nhận/trả) là chứng
> cứ; hư hỏng sinh ra **DamageClaim** do Admin xét.

---

## 2. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    RevokedAuthSession {
        uuid id PK
        datetime revokedAt
    }
    User            ||--o{ Item : "sở hữu"
    Category       ||--o{ Item : "phân loại"
    Category       ||--o{ ChecklistTemplateItem : "mẫu biên bản"
    Item            ||--o{ ItemPhoto : "ảnh thiết bị"
    User            ||--o{ PickupPoint : "tạo điểm nhận đồ (v2 #289)"
    Item            ||--o{ ItemPickupPoint : "gắn điểm nhận đồ"
    PickupPoint     ||--o{ ItemPickupPoint : "điểm công khai"
    PickupPoint     |o--o{ Booking : "snapshot điểm nhận (có thể NULL)"
    Item            ||--o{ RateTier : "giá theo số ngày"
    Item            ||--o| DepositPolicy : "% cọc"
    Item            ||--o{ CalendarDay : "1 dòng / ngày"
    User            ||--o{ Booking : "thuê"
    Item            ||--o{ Booking : "được thuê"
    Booking         ||--o{ ConditionReport : "PICKUP | RETURN"
    User            ||--o{ ConditionPhotoUpload : "tải ảnh bàn giao (v2)"
    Booking         ||--o{ ConditionPhotoUpload : "ảnh theo lượt thuê"
    ConditionReport |o--o{ ConditionPhotoUpload : "gắn vào biên bản"
    ChecklistTemplateItem ||--o{ ConditionReportEntry : "mục kiểm tra"
    ConditionReport ||--o{ ConditionReportEntry : "chi tiết biên bản"
    Booking         ||--o{ DamageClaim : "khiếu nại"
    Booking         ||--o{ DepositLedger : "append-only"
    Booking         ||--o{ Review : "tối đa 2 review / booking (hai chiều, v2 #312; v1 chưa dùng)"
    Booking         ||--o| RentalVoucher : "voucher phát hành"
    Booking         |o--o| RentalVoucher : "voucher dùng cho booking"
    RentalVoucher   ||--o{ Booking : "áp dụng, lịch sử giữ lại"
    Booking         |o--o{ CalendarDay : "ngày được đặt"
    User            ||--o{ ConditionReport : "người lập biên bản"
    User            ||--o{ DamageClaim : "người mở claim"
    User            |o--o{ DamageClaim : "người xử lý, có thể NULL"
    User            |o--o{ DepositLedger : "người ghi, có thể NULL"
    User            ||--o{ Review : "tác giả (authorId)"
    User            ||--o{ Review : "người nhận (targetId)"
    User            |o--o{ AuditLog : "actor, có thể NULL"
    User            ||--o{ Notification : "người nhận"
    User            ||--o{ RentalVoucher : "người nhận"
    Booking         |o--o{ Notification : "sự kiện booking, có thể NULL"
    Item            |o--o{ Notification : "sự kiện thiết bị, có thể NULL"

    User {
        serial  id PK
        text email UK
        text passwordHash "bcrypt"
        Role role "ADMIN | OWNER | RENTER"
        boolean isActive
    }
    Category {
        serial  id PK
        text name UK
    }
    ChecklistTemplateItem {
        serial  id PK
        int     categoryId FK
        text label
        boolean required
    }
    Item {
        serial  id PK
        int     ownerId FK
        int     categoryId FK
        text title
        text description
        text condition
        int     replacementValueVnd
        ItemStatus status "ACTIVE | ARCHIVED | SUSPENDED"
    }
    RateTier {
        serial id PK
        int    itemId FK
        int    minDays
        int    maxDays "NULL = trần mở"
        int    pricePerDayVnd
    }
    DepositPolicy {
        serial id PK
        int    itemId FK, UK
        int    percent "% cọc, chặn bởi policy"
    }
    CalendarDay {
        serial id PK
        int    itemId FK
        date   date
        CalendarDayKind kind "FREE | BOOKED | BLOCKED"
        int    bookingId FK "NULL nếu không BOOKED"
    }
    Booking {
        serial id PK
        int    itemId FK
        int    renterId FK
        date   startDate
        date   endDate
        BookingStatus status "9 trạng thái hoạt động — mục 5"
        int    totalVnd "snapshot"
        int    depositVnd "snapshot"
        int    rentalRefundPolicyVnd "mô phỏng, không phải tiền đã chuyển"
        int    voucherDiscountVnd "snapshot"
        int    appliedVoucherId FK "có thể NULL"
        int    pickupPointId FK "v2 #289, có thể NULL"
        text   pickupPointName "snapshot bất biến"
        text   pickupPointAddress "snapshot bất biến"
        text   pickupPointArea "snapshot bất biến"
        timestamp returnedAt "NULL trước khi trả; DB ghi một lần, UTC"
    }
    PickupPoint {
        serial id PK
        text   name
        text   publicAddress
        text   district
        text   city
        PickupPointStatus status "ACTIVE | INACTIVE"
        int    createdById FK
    }
    ItemPickupPoint {
        int    itemId PK, FK
        int    pickupPointId PK, FK
    }
    ConditionPhotoUpload {
        serial id PK
        text   filename UK
        int    uploaderId FK
        int    bookingId FK
        ReportPhase phase "PICKUP | RETURN"
        int    attachedReportId FK "NULL khi chờ gắn"
        timestamp expiresAt "TTL 24h nếu chưa gắn"
    }
    RentalVoucher {
        serial id PK
        text code UK
        int recipientId FK
        int sourceBookingId FK, UK
        int discountPercent "mặc định 10"
        int redeemedBookingId FK, UK "có thể NULL"
        timestamp redeemedAt "có thể NULL"
    }
    ConditionReport {
        serial id PK
        int    bookingId FK
        ReportPhase phase "PICKUP | RETURN"
        int    reporterId FK
    }
    DamageClaim {
        serial id PK
        int    bookingId FK
        int    openedById FK
        ClaimStatus status "OPEN | UNDER_REVIEW | RESOLVED"
        int    amountRequestedVnd "số tiền yêu cầu bồi thường"
        int    amountAwardedVnd "NULL trước khi Admin quyết"
        int    resolvedById FK "có thể NULL"
    }
    DepositLedger {
        serial id PK
        int    bookingId FK
        LedgerEntryType type "DEPOSIT_HELD | RELEASE | DEDUCT"
        int    amountVnd
        text eventKey "khóa sự kiện ổn định; unique (bookingId, eventKey, type)"
        int    createdById FK "NULL = hệ thống"
    }
    ItemPhoto {
        serial id PK
        int itemId FK
        text url
        boolean isBaseline
    }
    ConditionReportEntry {
        serial id PK
        int reportId FK
        int checklistItemId FK
        text labelSnapshot "DB lấy từ mẫu khi INSERT; bất biến"
        boolean requiredSnapshot "snapshot bắt buộc; bất biến"
        ReportItemState state "OK | NOT_OK"
        text note "có thể NULL"
        text photoUrl "có thể NULL"
    }
    Review {
        serial id PK
        int bookingId FK
        int authorId FK
        int targetId FK
        int rating "1..5 (CHECK; v2 #312)"
        text comment "có thể NULL"
    }
    PolicySetting {
        text key PK
        text value
        text note "có thể NULL"
        timestamp updatedAt
    }
    AuditLog {
        serial id PK
        int actorId FK "NULL = hệ thống"
        text action
        text entity
        text entityId "có thể NULL"
        jsonb detail "có thể NULL"
        timestamp createdAt
    }
    Notification {
        serial id PK
        int userId FK "người nhận"
        text code "NTF-001..003, NTF-005..014 (CHECK)"
        int bookingId FK "có thể NULL"
        int itemId FK "có thể NULL"
        timestamp readAt "NULL = chưa đọc, UTC"
        timestamp createdAt
    }
```

ERD hiển thị các cột chính; `PolicySetting` độc lập, không có FK. Các kiểu
`Role`, `BookingStatus`, `CalendarDayKind`, `ItemStatus`, `ReportPhase`,
`ReportItemState`, `ClaimStatus`, `LedgerEntryType` là enum PostgreSQL.
`timestamp` trong sơ đồ là `timestamp(3) without time zone`, quy ước lưu UTC.
Quan hệ Booking–CalendarDay dùng FK ghép `(bookingId, itemId)`; các unique ghép
khác xem schema. Ký hiệu `|o` ở phía cha cho phép FK nullable ở bảng con.

### Hai quan hệ dễ nhầm, giải thích kỹ

**a) `CalendarDay` không trỏ thẳng `Booking` bắt buộc.** `bookingId` chỉ
được set khi `kind = BOOKED`; ngày `BLOCKED` (bảo trì) và `FREE` để NULL.
Cột này phục vụ truy ngược "ngày này thuộc booking nào" mà không cần khoảng
ngày logic nào khác.

DB có CHECK `BOOKED <=> bookingId IS NOT NULL`. Khóa ngoại ghép
`CalendarDay(bookingId, itemId) → Booking(id, itemId)` bảo đảm cùng thiết bị.
Trigger kiểm tra ngày trong `[startDate, endDate]`, đồng thời ngăn sửa booking
làm các ngày đã liên kết rơi ra ngoài khoảng thuê. Các CHECK/trigger nằm trong
migration SQL; `db push` không cài đặt chúng.

Thao tác gắn lịch UPDATE không đổi giá trị startDate của booking để tạo phiên
bản dòng mới. Nhờ đó transaction REPEATABLE READ có snapshot cũ bị từ chối
serialization, thay vì bỏ sót ngày vừa được transaction khác thêm. Service cần
xử lý lỗi tương tranh/retry toàn transaction; không retry riêng một phần giao dịch.

**b) `Booking` lưu snapshot tiền (`totalVnd`, `depositVnd`)** thay vì tính
lại từ `RateTier`/`DepositPolicy` lúc đọc. Chủ thiết bị có quyền sửa
giá — lượt thuê đã chốt phải giữ nguyên con số thời điểm đặt, nếu không sổ
cọc sẽ lệch với tiền đã ghi.

DB bảo vệ totalVnd và depositVnd bất biến từ lúc INSERT booking, kể cả chưa có
ledger. CHECK yêu cầu tiền không âm và endDate >= startDate; khoảng thuê bao
gồm cả hai đầu, nên cùng ngày là một ngày thuê hợp lệ ở tầng dữ liệu.

---

## 3. Từ điển dữ liệu (chỉ các cột có nghiệp vụ)

Ký hiệu: **PK** khóa chính · **FK** khóa ngoại · **UK** unique.

### 3.1. `User`

| Cột | Kiểu | NULL? | Mặc định | Khóa | Ý nghĩa |
| --- | --- | --- | --- | --- | --- |
| `id` | `serial` | Không | tự tăng | PK | Mã tài khoản |
| `email` | `text` | Không | - | UK | Đăng nhập |
| `passwordHash` | `text` | Không | - | | bcrypt — **không bao giờ trả về client** (ADR-002) |
| `fullName` | `text` | Không | - | | Tên hiển thị |
| `role` | `Role` | Không | `RENTER` | | `ADMIN \| OWNER \| RENTER` — đúng 3 vai trò (ADR-007) |
| `isActive` | `boolean` | Không | `true` | | Admin khoá → chặn đăng nhập |

### `RevokedAuthSession`

Mỗi bản ghi lưu ID ngẫu nhiên của một lần đăng nhập đã bị thu hồi và
thời điểm thu hồi. Bảng độc lập với `User` và chỉ lưu ID cùng dấu thời gian.
Khóa chính cho phép đăng xuất lại mà vẫn chỉ ghi một dòng. Bản ghi được giữ
để Auth.js từ chối mọi JWT còn hiệu lực có cùng ID, kể cả JWT đã làm mới.

### 3.2. `Item`

| Cột | Kiểu | NULL? | Mặc định | Khóa | Ý nghĩa |
| --- | --- | --- | --- | --- | --- |
| `ownerId` | `int` | Không | - | FK → User | Chủ thiết bị |
| `categoryId` | `int` | Không | - | FK → Category | Quyết định checklist biên bản |
| `title`, `description` | `text` | Không/Có | - | | Tiêu đề và mô tả chi tiết tin đăng (bắt buộc không rỗng ở tầng ứng dụng) |
| `condition` | `text` | Có | - | | Tình trạng hiện tại của thiết bị, tách riêng khỏi `description` (bắt buộc không rỗng ở tầng ứng dụng, #288) |
| `replacementValueVnd` | `int` | Không | - | | Giá trị thay thế — nền tính cọc |
| `status` | `ItemStatus` | Không | `ACTIVE` | | `ARCHIVED` ẩn khỏi tìm kiếm; `SUSPENDED` do Admin |

### 3.3. `RateTier` + `DepositPolicy`

| Cột | Ý nghĩa |
| --- | --- |
| `minDays` / `maxDays` | Khoảng ngày áp giá. `maxDays NULL` = trần mở. `@@unique([itemId, minDays])` |
| `pricePerDayVnd` | Giá/ngày trong khoảng |
| `percent` | % cọc trên `replacementValueVnd`; giới hạn nghiệp vụ lấy từ `PolicySetting` có `key = 'deposit_cap_percent'`, không phải cột cùng tên |

RateTier có CHECK minDays >= 1, maxDays NULL hoặc >= minDays, giá không âm.
Trigger serialize INSERT/UPDATE theo dòng Item và từ chối các khoảng giao nhau,
kể cả hai writer đồng thời và maxDays NULL. Khoảng 1–2 và 3–6 hợp lệ; 1–3 và
3–6 giao nhau tại ngày 3, không hợp lệ. Không tự bắt buộc phủ kín mọi số ngày.

### 3.4. `CalendarDay` — bảng quan trọng thứ hai

| Cột | Kiểu | NULL? | Mặc định | Khóa | Ý nghĩa |
| --- | --- | --- | --- | --- | --- |
| `itemId` | `int` | Không | - | FK → Item | Của thiết bị nào |
| `date` | `date` | Không | - | | Một ngày lịch (UTC) |
| `kind` | `CalendarDayKind` | Không | `FREE` | | `FREE` trống · `BOOKED` đang thuê · `BLOCKED` chủ chặn |
| `bookingId` | `int` | Có | `NULL` | FK ghép `(bookingId, itemId)` → `Booking(id, itemId)` | Chỉ set khi `kind = BOOKED` |

**Ràng buộc:**

```sql
UNIQUE ("itemId", "date")
```

### 3.5. `Booking` và `RentalVoucher`

`Booking.totalVnd` là số tiền thuê sau voucher (nếu có); `voucherDiscountVnd`
lưu khoản giảm làm snapshot và `appliedVoucherId` giữ liên kết lịch sử. Voucher
được cấp cho Renter khi Owner hủy booking đã duyệt (hoặc Admin hủy khẩn cấp do
lỗi Owner ở v2 `#295`), giảm 10% một lần và không có ngày hết hạn. Ở **v1**, hệ
thống tự áp dụng voucher chưa dùng cũ nhất (ADR-010); ở **v2 (`#315`)**, Renter
chọn 0 hoặc 1 `voucherId` khi đặt thuê (`ERR-USR-025` nếu không hợp lệ). Voucher
được mở lại nếu booking được áp dụng bị từ chối hoặc hủy trước khi nhận thiết bị.

`rentalRefundPolicyVnd` ghi số tiền thuê đủ điều kiện hoàn theo chính sách:
100% khi Owner hủy đã duyệt, Admin hủy khẩn cấp đơn đã duyệt (`#295`), hoặc
Renter hủy đã duyệt trước giờ nhận trên 48 giờ; ở **v2 (`#295`)** Renter hủy
trong khoảng `0 < startDate - now ≤ 48h` ghi nhận 50% mô phỏng kèm cảnh báo
không chặn (`ERR-USR-021`), sau mốc bắt đầu là 0%. Đây là số tiền mô phỏng;
không xác nhận giao dịch đã chuyển vì chưa có PSP.

### 3.6. `Review` (Đánh giá hai chiều — US-015 / #312)

> **v1 vs v2:** Ở **v1**, bảng `Review` tồn tại sẵn với `UNIQUE ("bookingId")`
> (tối đa 1 review/booking) nhưng chưa có API/UI sử dụng. Ở **v2 (`#312`, PR `#387`)**,
> `Review` được nâng cấp thành đánh giá hai chiều sau quyết toán (`CLOSED`/`RESOLVED`)
> theo hợp đồng [e4-f9-t1-mutual-review-contract.md](../planning/e4-f9-t1-mutual-review-contract.md).

| Cột | Kiểu | NULL? | Mặc định | Khóa | Ý nghĩa |
| --- | --- | --- | --- | --- | --- |
| `id` | `serial` | Không | tự tăng | PK | Mã đánh giá |
| `bookingId` | `int` | Không | - | FK → Booking (`ON DELETE RESTRICT`) | Lượt thuê được đánh giá |
| `authorId` | `int` | Không | - | FK → User (`ON DELETE RESTRICT`) | Người chấm (lấy từ phiên đăng nhập) |
| `targetId` | `int` | Không | - | FK → User (`ON DELETE RESTRICT`), INDEX | Người nhận đánh giá (bên đối diện của booking) |
| `rating` | `int` | Không | - | `CHECK ("rating" BETWEEN 1 AND 5)` | Điểm số nguyên từ 1 đến 5 |
| `comment` | `text` | Có | `NULL` | | Nhận xét tùy chọn (≤ 500 ký tự ở ứng dụng) |
| `createdAt` | `timestamp` | Không | `now()` | | Thời điểm tạo (UTC) |

**Ràng buộc:**

```sql
UNIQUE ("bookingId", "authorId")
CHECK ("rating" BETWEEN 1 AND 5)
CHECK ("authorId" <> "targetId")
```

Migration `20261219010000_mutual_review_contract` chuyển đổi an toàn từ `UNIQUE ("bookingId")` sang `UNIQUE ("bookingId", "authorId")`, thêm và backfill 100% `targetId` cho các bản ghi cũ trước khi siết `NOT NULL`, không xóa dữ liệu lịch sử. Trigger `Review_check_integrity` kiểm tra `(authorId, targetId)` là đúng cặp `(Booking.renterId, Item.ownerId)` khi `INSERT` và chặn `UPDATE`/`DELETE` (append-only).

---

## 4. Ràng buộc quan trọng nhất: chống đặt chồng

```sql
UNIQUE ("itemId", "date")   -- Prisma: @@unique([itemId, date])
```

> "Một thiết bị, một ngày lịch, **chỉ tồn tại đúng một dòng**."

### Vì sao là unique thay vì partial unique index?

Template MedBook dùng **partial unique index** (`WHERE status IN (...)`) vì
bảng của họ chỉ tạo dòng `appointments` khi có người đặt, và lịch đã hủy vẫn
nằm lại. GearLoop ngược lại: **dòng lịch luôn tồn tại cho mọi ngày** (60 ngày
tới theo dữ liệu seed), đặt/hủy cập nhật **cả `kind` và `bookingId`**:

| Kịch bản | Với `@@unique([itemId, date])` |
| --- | --- |
| An đặt ngày 14/11 → Owner từ chối | Cùng dòng đổi `kind = FREE`, `bookingId = NULL`. Linh đặt lại bình thường |
| Hai Renter đặt cùng ngày | UPDATE có điều kiện FREE trong transaction; kiểm tra đủ số dòng, bên thua rollback |
| Script chèn thẳng dòng lịch trùng | Unique từ chối INSERT trùng; UPDATE cùng dòng cần điều kiện riêng |

Khi chiếm lịch, đặt `kind = BOOKED` cùng `bookingId` của booking. Khi giải phóng,
đặt `kind = FREE` cùng `bookingId = NULL` trong một UPDATE. Chỉ đổi `kind`
sẽ vi phạm CHECK nếu `bookingId` không khớp; chỉ giải phóng các ngày thuộc
booking đang xử lý, trong cùng transaction với trạng thái booking và sổ cọc.

Nguyên tắc mirror từ [ADR-004 của template](https://github.com/NgDucLoc/MedBook-Case-Study-Base/blob/main/doc/adr/004-transaction-lock-booking.md):
*quy tắc nghiệp vụ sống còn thì đặt ở cả code lẫn database.* Trong
luồng booking cần kiểm tra số ngày chiếm được để trả lỗi 409 thân thiện.
`@@unique([itemId, date])` chỉ bảo vệ tính duy nhất của dòng lịch, không tự khóa
truy vấn đọc hay ngăn ghi đè bookingId. Luồng đặt thuê thực tế tại
`src/server/services/booking.service.ts` chạy trong PostgreSQL `Serializable`
transaction kết hợp khóa dòng chuẩn hóa (`rowLockRepository`) và `UPDATE` có
điều kiện `kind = FREE AND bookingId IS NULL`.

Đặt booking là **một transaction**: tạo `Booking(REQUESTED)` → chiếm đủ ngày
FREE → ghi `DepositLedger(DEPOSIT_HELD)` bằng snapshot cọc (bỏ qua nếu cọc 0)
→ chuyển booking sang `DEPOSIT_HELD`. Có điều kiện nào thất bại → rollback
toàn bộ. Owner duyệt sau đó: `DEPOSIT_HELD → APPROVED`, không giữ cọc lần hai.

---

## 5. Vòng đời dữ liệu (State Machine)

`Booking.returnedAt` là timestamp UTC do trigger ghi một lần khi chuyển RETURNED;
không nhận timestamp do client cung cấp, không đổi khi sửa updatedAt hay xử lý
claim. Hạn nhả cọc tính từ returnedAt cộng số giờ trong `PolicySetting` có
`key = 'claim_window_hours'` (seed mặc định 48 giờ), không phải cột của Booking.

Các sơ đồ và bảng dưới đây phản ánh **state machine đã triển khai thực tế**
trong `booking.service.ts`, `condition-report.service.ts`,
`deposit-history.service.ts` và `claim-review.service.ts` (đối chiếu
[api-contract.md](./api-contract.md) và phạm vi bảo vệ DB ở mục 6).

### 5.1. Vòng đời `Booking`

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : Renter đặt lịch<br/>POST /api/bookings
    REQUESTED --> DEPOSIT_HELD : hoàn tất giữ cọc trong transaction tạo booking
    DEPOSIT_HELD --> APPROVED : Owner duyệt (+ cấp cặp OTC ở v2 #290)
    DEPOSIT_HELD --> CANCELLED : Owner từ chối, Renter hủy hoặc Admin hủy khẩn cấp (v2 #295)<br/>(RELEASE toàn bộ HOLD, FREE và bookingId NULL)
    APPROVED --> CANCELLED : Renter, Owner hoặc Admin hủy trước PICKED_UP<br/>(RELEASE toàn bộ HOLD, FREE và bookingId NULL)
    APPROVED --> PICKED_UP : Renter xác nhận nhận đồ + OTC (v2)<br/>+ biên bản PICKUP
    PICKED_UP --> RETURNED : Owner xác nhận trả đồ + OTC (v2)<br/>+ biên bản RETURN (trigger ghi returnedAt UTC)
    RETURNED --> CLOSED : hết claim_window_hours không claim<br/>→ ledger RELEASE (v1: khi đọc /deposits; v2 #284: cron /api/cron/deposits)
    RETURNED --> RETURNED : Owner hoặc Renter mở claim từ mục RETURN NOT_OK<br/>→ giữ cọc
    RETURNED --> RESOLVED : Admin phân xử claim<br/>→ ledger DEDUCT và/hoặc RELEASE
    DISPUTED --> RESOLVED : Admin phân xử booking đã ở DISPUTED
    CANCELLED --> [*]
    CLOSED --> [*]
    RESOLVED --> [*]
```

`CANCELLED` kết thúc luồng từ chối hoặc hủy trước `PICKED_UP` (tách biệt khỏi
`CLOSED`, theo quyết định chốt ngày 30/11/2026); `CLOSED` kết thúc luồng trả máy
không có claim; `RESOLVED` kết thúc luồng phân xử claim theo
[api-contract.md](./api-contract.md) mục 6. Không có trạng thái trung gian giữa
`PICKED_UP` và `RETURNED` trong luồng bàn giao thực tế, không có bước
`RESOLVED → CLOSED` và không triển khai trạng thái `EXPIRED` (Q3).

### 5.2. Bảng chuyển trạng thái (trích)

| Từ | Sang | Ai được làm | Điều kiện / Vi phạm |
| --- | --- | --- | --- |
| (mới) | `REQUESTED` | Renter | Ngày không FREE → `409` (`ERR-USR-001`) hoặc `400` (`ERR-USR-005`) |
| `REQUESTED` | `DEPOSIT_HELD` | Hệ thống, trong transaction tạo booking | Đã chiếm đủ lịch, đổi voucher (nếu chọn) và ghi cọc; cọc 0 không ghi ledger |
| `DEPOSIT_HELD` | `APPROVED` | Owner (chủ item) | Renter tự duyệt → `403`; không ghi cọc lần hai; v2 `#290` cấp cặp OTC trong `AuditLog` |
| `DEPOSIT_HELD` | `CANCELLED` | Owner (từ chối), Renter (hủy) hoặc Admin (hủy khẩn cấp v2 `#295`) | Lịch `kind = FREE`, `bookingId = NULL`; ghi `RELEASE` toàn bộ HOLD > 0; hoàn voucher đã áp dụng |
| `APPROVED` | `CANCELLED` | Renter, Owner hoặc Admin (v2 `#295`) trước `PICKED_UP` | Lịch `kind = FREE`, `bookingId = NULL`; ghi `RELEASE` toàn bộ HOLD > 0; hủy sau `PICKED_UP` → `ERR-USR-007` |
| `APPROVED` | `PICKED_UP` | **Renter** (người thuê của booking) | Biên bản `PICKUP` đầy đủ mục required + 1–10 ảnh hợp lệ + mã OTC (v2 `#290`) |
| `PICKED_UP` | `RETURNED` | **Owner** (chủ item) | Biên bản `RETURN` đầy đủ mục required + 1–10 ảnh hợp lệ + mã OTC (v2 `#290`); trigger DB ghi `returnedAt` một lần (UTC) |
| `RETURNED` | `CLOSED` | **Hệ thống** (`v1`: khi đọc `/deposits`; `v2 #284`: cron `GET /api/cron/deposits`) | Không claim trong `claim_window_hours` → `RELEASE` (idempotent qua `eventKey`) |
| `RETURNED` | `RETURNED` | Owner hoặc Renter của booking | Mở claim (`POST /api/claims`) trong cửa sổ Q4, dẫn chiếu mục `NOT_OK` của biên bản `RETURN` và giữ nguyên HOLD |
| `RETURNED` / `DISPUTED` | `RESOLVED` | Admin | Claim `OPEN` hoặc `UNDER_REVIEW`; cả 2 biên bản tồn tại; `0 ≤ amountAwardedVnd ≤ heldVnd` (vượt → `ERR-USR-019`); ghi `DEDUCT` và/hoặc `RELEASE` dương |
| `CANCELLED` / `CLOSED` | bất kỳ | **Không ai** | Trạng thái kết thúc |
| `RESOLVED` | bất kỳ | **Không ai trong luồng hiện tại** | Kết thúc phân xử claim |

Ba điều cần nhớ:

1. `CANCELLED`, `CLOSED` và `RESOLVED` là các trạng thái kết thúc của các nhánh
   trong luồng đang mô tả — thuê lại phải tạo booking mới. Enum ở DB không tự
   chặn việc chuyển trạng thái ra khỏi các trạng thái này.
2. Chuyển trạng thái là **UPDATE có điều kiện**:
   `UPDATE "Booking" SET status='APPROVED' WHERE id=$1 AND status='DEPOSIT_HELD' RETURNING id`
   — không trả dòng nào nghĩa là state sai → ném `409`. Không có khe hở thời gian.
3. Timer nhả cọc và auto-suspension là **so sánh timestamp thuần** — không ML (giới hạn môn học).

### 5.3. Vòng đời `DamageClaim`

```mermaid
stateDiagram-v2
    [*] --> OPEN : mở từ biên bản RETURN có NOT_OK
    OPEN --> UNDER_REVIEW : Admin nhận xét
    OPEN --> RESOLVED : Admin chốt quyết định trực tiếp
    UNDER_REVIEW --> RESOLVED : chốt award ≤ deposit
```

---

## 6. Phạm vi bảo vệ và hạn chế đã biết

### 6.1. Quy tắc DB đã bảo vệ

- `Review` (#312, migration `20261219010000_mutual_review_contract`): đổi duy nhất sang `UNIQUE ("bookingId", "authorId")`, bổ sung và backfill `targetId` (`NOT NULL`, `ON DELETE RESTRICT`, `INDEX "Review_targetId_idx"`), bảo toàn 100% bản ghi cũ. Bổ sung `CHECK ("rating" BETWEEN 1 AND 5)` (`Review_rating_range_check`), `CHECK ("authorId" <> "targetId")` (`Review_author_target_diff_check`) và trigger `Review_check_integrity` ép `(authorId, targetId)` là đúng cặp đối diện của booking và chặn mọi `UPDATE`/`DELETE` (lỗi `23514`, append-only).
- `PickupPoint` và `ItemPickupPoint` (#289, migration
  `20261219000000_add_pickup_points`): chỉ lưu trường công khai (`name`,
  `publicAddress`, `district`, `city`, `note`), có CHECK độ dài và không chứa
  chuỗi toàn khoảng trắng; FK `PickupPoint.createdById`,
  `ItemPickupPoint.pickupPointId` và `Booking.pickupPointId` dùng
  `ON DELETE RESTRICT`. Trên `Booking`, 4 cột snapshot (`pickupPointId`,
  `pickupPointName`, `pickupPointAddress`, `pickupPointArea`) có CHECK đồng
  nhất NULL (cả 4 cùng NULL cho booking cũ hoặc cùng có giá trị không rỗng cho
  booking mới) và được trigger `check_booking_links()` khóa bất biến khi
  UPDATE (lỗi `23514`). Sửa điểm gốc sau đó không làm thay đổi snapshot của
  lượt thuê đã tạo.
- `Notification`: bảng thông báo in-app MVP có CHECK
  `Notification_code_valid_check` chấp nhận 13 mã đang kích hoạt
  (`NTF-001..003`, `NTF-005..014`; trong đó `NTF-014` bổ sung ở migration
  `20261219120000_add_saved_search_alerts` cho US-014), từ chối `NTF-004` và
  mã tùy ý; các khóa ngoại `userId`, `bookingId`, `itemId` dùng
  `ON DELETE RESTRICT` để bảo toàn lịch sử và có index `(userId, readAt)`,
  `(userId, createdAt)`, `(bookingId)`.
- `SavedSearchAlert` và `SavedSearchAlertDelivery` (US-014, migration
  `20261219120000_add_saved_search_alerts`): lưu bộ lọc riêng tư của `RENTER`
  sau khi đồng ý rõ ràng (`consentAcceptedAt`), có CHECK
  `SavedSearchAlert_date_range_check` (`"fromDate" <= "toDate"`). Bảng tracking
  `SavedSearchAlertDelivery` có `UNIQUE("alertId", "itemId")` để chống gửi
  trùng `NTF-014` khi thử lại hoặc chạy song song; FK `alertId` dùng
  `ON DELETE CASCADE` để hủy đăng ký dọn bản ghi tracking trong khi vẫn giữ
  nguyên `Notification` đã gửi (`notificationId` dùng `ON DELETE RESTRICT`).
- ConditionReportEntry lưu labelSnapshot và requiredSnapshot, được trigger lấy
  từ template đúng category khi INSERT; caller không thể giả snapshot. Sửa mẫu
  sau đó không đổi nội dung lịch sử. Identity/snapshot của entry không được sửa.
- ConditionReport và ConditionReportEntry chỉ được thêm mới (#283, migration
  `20261218000000_condition_report_append_only`): trigger chặn UPDATE, DELETE và
  TRUNCATE với lỗi 23514, kể cả sửa ghi chú, trạng thái hay `photoUrl`. Bản ghi
  biên bản và lượt thuê chứa biên bản vì vậy không xóa được; dữ liệu kiểm thử chỉ
  dọn bằng transaction rollback hoặc DROP SCHEMA riêng.
- ConditionPhotoUpload đã gắn biên bản (`attachedReportId` NOT NULL) cũng không
  sửa, xóa được (trigger cùng migration, lỗi 23514); TRUNCATE bị chặn. Ảnh chờ vẫn
  được gắn (NULL → reportId) và dọn khi quá hạn (#282).
- AuditLog có trigger chặn UPDATE/DELETE. Seed phát hiện booking/ledger/audit
  thì bỏ qua và exit 0. Khi chưa có nghiệp vụ, wipe + seed là một transaction
  SERIALIZABLE; lỗi rollback toàn bộ, CalendarDay xóa trước Booking.
- AuditLog.actorId, DepositLedger.createdById và DamageClaim.resolvedById dùng
  ON DELETE RESTRICT. Xóa user có lịch sử bị FK từ chối trực tiếp (23503), không
  SET NULL gây UPDATE ngầm vào bảng append-only. isActive dùng khóa tài khoản;
  các FK nullable vẫn cho phép NULL cho tác vụ hệ thống như trước.
- Migration bổ sung snapshot cho bản ghi cũ từ mẫu hiện có, không phục hồi được
  nhãn trước các lần sửa mẫu trong quá khứ. returnedAt cũ chỉ lấy từ biên bản
  RETURN; booking RETURNED thiếu biên bản khiến migration bị chặn để DB OWNER
  kiểm tra dữ liệu, không tự lấy updatedAt làm thời điểm trả.

- Ledger: `amountVnd > 0`, `eventKey` không rỗng, unique theo
  `(bookingId, eventKey, type)`; chỉ một `DEPOSIT_HELD` mỗi booking và số tiền
  phải bằng đúng `Booking.depositVnd`. Các luồng từ chối, hủy trước khi nhận đồ
  và tự động giải tỏa cọc đều ghi bút toán `RELEASE` theo ADR-009; số dư 0 không
  ghi bút toán số tiền 0.
  Số dư hoạt động = `DEPOSIT_HELD − RELEASE − DEDUCT`. Trigger serialize ghi cọc,
  chặn chi vượt số dư và chặn sửa/xóa bút toán. Trigger Booking chặn mọi thay đổi
  `totalVnd`, `depositVnd`, `voucherDiscountVnd` và `appliedVoucherId` từ lúc
  tạo booking, kể cả chưa có ledger. Voucher được gắn ngay lúc INSERT Booking;
  luồng đặt không cập nhật lại các snapshot này. Xem
  [ADR-004](./adrs/004-deposit-ledger.md) và
  [ADR-009](./adrs/009-cancellation-deposit-release.md).
  `eventKey` là khóa sự kiện ổn định do server tạo, giữ nguyên khi retry; cùng
  sự kiện phân xử có thể ghi `DEDUCT` và `RELEASE` với cùng `eventKey`, khác `type`.

### 6.2. Quy tắc cần kiểm tra ở service khi triển khai

| Quy tắc nghiệp vụ | DB hiện tại | Trách nhiệm service |
| --- | --- | --- |
| `DamageClaim.amountAwardedVnd <= Booking.depositVnd` | Chưa có CHECK/trigger trực tiếp trên field award; ledger chỉ chặn gián tiếp qua số dư. CHECK một dòng trên chính bảng `DamageClaim` (lưới an toàn) chưa có, sẽ bổ sung cùng migration khi pod C xác nhận | Service validate là chính: vượt cọc → HTTP 400 + mã USR theo catalog (`src/lib/error-catalog.ts`); phần liên bảng chặn gián tiếp bởi trigger sổ cọc và service (chốt 13/11/2026 — pod C xác nhận trước E2-F5-T3) |
| Mở claim cần biên bản RETURN có `NOT_OK` | FK bảo vệ liên kết booking, chưa kiểm tra điều kiện NOT_OK khi tạo claim | Kiểm tra biên bản, quyền mở claim và cửa sổ claim |
| `Review.rating` trong 1–5 và đánh giá hai chiều | Đã có `UNIQUE ("bookingId", "authorId")`, `CHECK ("rating" BETWEEN 1 AND 5)`, `CHECK ("authorId" <> "targetId")` và trigger kiểm tra cặp đối tác + append-only (`20261219010000_mutual_review_contract`) | Service validate Zod `.strict()`, kiểm tra điều kiện quyết toán (`CLOSED`/`RESOLVED`, không có claim mở, số dư cọc = 0), bắt `P2002` → `ERR-USR-027` và ghi `AuditLog("review.create")` |
| Chuyển trạng thái booking, quyền thao tác và điều kiện đi kèm | Enum giới hạn tên trạng thái; trigger returnedAt không thay thế state machine | Kiểm tra role/quyền sở hữu, trạng thái nguồn, biên bản và cập nhật có điều kiện trong transaction |

Các quy tắc trên đã được triển khai và kiểm thử trong `claim-review.service.ts`,
`booking.service.ts`, `condition-report.service.ts`, `deposit-history.service.ts`,
`moderation-policy.service.ts` và (ở v2 `#312`) API đánh giá hai chiều `Review`
(v1 chưa sử dụng bảng `Review`).

### 6.3. Quy ước và giới hạn khác

- Enum bút toán `HOLD` trong kế hoạch Excel được thống nhất thành `DEPOSIT_HELD`;
  trạng thái Booking cùng tên thể hiện bước giữ cọc đã hoàn tất.

- `ItemPhoto.url` là URL ngoài — **không có xác minh ảnh tự động** (cấm AI/CV);
  độ tin cậy dựa vào slot ảnh bắt buộc theo checklist + Admin xét khiếu nại.
- Tiền cọc là **sổ ghi nội bộ** (`DepositLedger`) — chưa nối cổng thanh toán.
- Toàn bộ thời gian xử lý theo **UTC**; UI hiển thị giờ Việt Nam (+07).
- `AuditLog` chiếm chỗ theo thời gian — chưa có archival (ngoài phạm vi môn học).
