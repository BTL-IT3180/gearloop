# E4-F9-T1 (#311) — Hợp đồng đặc tả đánh giá hai chiều sau quyết toán (US-015)

> [!IMPORTANT]
> **Trạng thái: Đề xuất (chưa phê duyệt).** Tài liệu này là **PR Contract** của
> phạm vi đề xuất P1 (`US-015`, parent `E4-F9 #265`), **không phải bản sửa**
> `US-001–013`. Không tự phê duyệt `US-015`, chưa sửa code ứng dụng, chưa sửa
> `prisma/schema.prisma` và chưa tạo file migration thật. Chỉ bắt đầu `#312`
> (DB/API) và `#313` (giao diện & E2E) sau khi mọi dòng ở §10 được ký duyệt.

## 1. Phạm vi, lý do và phụ thuộc — `Đề xuất (chưa phê duyệt)`

Trong 13 user story nền MVP (`US-001–013`), đánh giá hai chiều được đặt ngoài
phạm vi để tập trung vào vòng đời đặt thuê, sổ cọc và phân xử. Model `Review`
trong `prisma/schema.prisma` hiện chỉ là khung ban đầu với ràng buộc một đánh
giá mỗi lượt thuê (`bookingId @unique`), chưa có người nhận và chưa có API/UI.

`US-015` (đề xuất P1 — Sprint 4) mở lại tính năng **đánh giá hai chiều** với hai
mục tiêu gọn, an toàn dữ liệu và quyền riêng tư:

1. **Gửi đánh giá hai chiều:** sau khi lượt thuê đã đóng (`CLOSED`) hoặc đã giải
   quyết tranh chấp (`RESOLVED`) **và đã hoàn tất quyết toán**, cả `OWNER` và
   `RENTER` của lượt đó đều được gửi tối đa **một** đánh giá (điểm nguyên `1..5`
   và nhận xét tùy chọn) cho phía đối diện.
2. **Tổng hợp điểm ẩn danh trên hồ sơ:** chỉ người có quyền xem hồ sơ người nhận
   mới thấy **điểm trung bình** và **số lượt tổng hợp**; không trả về danh tính
   người chấm hay chi tiết lượt thuê.

**Phụ thuộc trực tiếp:**

- `US-011` — Xác nhận trả đồ (`POST /api/bookings/:id/return` chuyển
  `PICKED_UP → RETURNED`, DB ghi `returnedAt` để làm mốc `claim_window_hours`
  tự nhả cọc và đóng phiên `CLOSED` theo `US-009`).
- `US-012` — Phân xử tranh chấp (`POST /api/admin/claims/:id/resolve` chuyển
  `RETURNED/DISPUTED → RESOLVED`, ghi đủ `DEDUCT`/`RELEASE` đưa số dư cọc về 0).
- `US-001` — Xác thực phiên, RBAC và kiểm tra tài khoản hoạt động (`isActive`).

**Ngoài phạm vi:** sửa/xóa đánh giá sau khi gửi, trả lời/báo cáo đánh giá, hiển
thị danh sách review công khai kèm nhận xét/tên người chấm/lượt thuê, chấm điểm
theo nhiều tiêu chí phụ, tự động khóa tài khoản theo điểm thấp hay chấm điểm
bằng AI/ML.

## 2. Hiện trạng schema và code (đối chiếu `main`)

| Phần | Vị trí | Hiện trạng | Khoảng trống cần xử lý ở `#312` |
| --- | --- | --- | --- |
| Model `Review` | `prisma/schema.prisma` L393–403 | `id`, `bookingId @unique`, `authorId`, `rating Int`, `comment String?`, `createdAt` | Đổi unique sang `@@unique([bookingId, authorId])`; thêm `targetId Int` + index `@@index([targetId])` |
| Quan hệ trên `Booking` | `prisma/schema.prisma` L235 | `review Review?` (1-1) | Đổi sang `reviews Review[]` (1-nhiều, tối đa 2 bản ghi) |
| Quan hệ trên `User` | `prisma/schema.prisma` L96 | `reviews Review[]` (chỉ tác giả) | Tách 2 quan hệ tường minh `reviewsAuthored` (`authorId`) và `reviewsReceived` (`targetId`) |
| Ràng buộc SQL | `prisma/migrations/20261101000000_booking_calendar_ledger_integrity/migration.sql` | `CREATE UNIQUE INDEX "Review_bookingId_key" ON "Review"("bookingId")`; chưa có `CHECK` cho `rating` | Xóa `Review_bookingId_key`, tạo `Review_bookingId_authorId_key`, thêm `CHECK ("rating" BETWEEN 1 AND 5)` và `CHECK ("targetId" <> "authorId")` |
| API / Service / UI | `src/app/api/**`, `src/server/**`, `src/app/(app)/**` | Chưa có endpoint, service, repository hay form đánh giá | Triển khai ở `#312` (DB/API) và `#313` (UI/E2E) |

## 3. Bảng tiêu chí nghiệm thu (AC) và quy tắc nghiệp vụ (BR) — `Đề xuất (chưa phê duyệt)`

Toàn văn `Given/When/Then` đặt tại
[gearloop_user_story_specs.md](../user-stories/gearloop_user_story_specs.md) mục
`US-015` (§§4–5).

| Mã AC | Kịch bản kiểm chứng | BR liên quan |
| --- | --- | --- |
| `AC-015-01` | Happy path hai chiều trên lượt thuê `CLOSED` đã quyết toán (Renter chấm Owner và Owner chấm Renter) | `BR-015-01`, `BR-015-02`, `BR-015-03`, `BR-015-04` |
| `AC-015-02` | Happy path sau tranh chấp `RESOLVED` đã quyết toán (`DepositLedger` số dư = 0) | `BR-015-02`, `BR-015-03` |
| `AC-015-03` | Chặn khi lượt thuê chưa `CLOSED`/`RESOLVED`, còn claim mở hoặc số dư cọc ≠ 0 → `409 ERR-USR-026` | `BR-015-02` |
| `AC-015-04` | Chặn gửi trùng (tuần tự hoặc đồng thời) cho cùng `(bookingId, authorId)` → `409 ERR-USR-027` | `BR-015-01`, `BR-015-06` |
| `AC-015-05` | Máy chủ bỏ qua/từ chối `targetId`/`authorId` giả mạo từ client, luôn tự suy ra người nhận từ `Booking` | `BR-015-03` |
| `AC-015-06` | Validation `rating` nguyên `1..5` và `comment` ≤ 500 ký tự → `400 ERR-USR-005`; DB ép `CHECK (rating BETWEEN 1 AND 5)` | `BR-015-04` |
| `AC-015-07` | `GET /api/users/:id/review-summary` chỉ trả `{ targetUserId, averageRating, reviewCount }`, không lộ người chấm hay chi tiết lượt thuê | `BR-015-05` |
| `AC-015-08` | Phân quyền: chưa đăng nhập → `401 ERR-SYS-003`; tài khoản khóa → `403 ERR-USR-011`; `ADMIN` gửi đánh giá hoặc người không có quyền xem hồ sơ → `403 ERR-USR-008` | `BR-015-05`, `BR-015-06` |

| Mã BR | Tóm tắt quy tắc |
| --- | --- |
| `BR-015-01` | Một đánh giá mỗi người chấm trong lượt thuê: `UNIQUE (bookingId, authorId)`, tối đa 2 bản ghi/booking, không sửa/xóa |
| `BR-015-02` | Chỉ cho chấm khi `booking.status ∈ { CLOSED, RESOLVED }`, không còn `DamageClaim` `OPEN`/`UNDER_REVIEW` và số dư `DepositLedger` = `0` |
| `BR-015-03` | Máy chủ tự xác định `authorId` từ phiên và `targetId` từ `Booking` (`renterId` ↔ `item.ownerId`); không tin client |
| `BR-015-04` | `rating` là số nguyên `1..5` (Zod + SQL `CHECK (rating BETWEEN 1 AND 5)`); `comment` tùy chọn ≤ 500 ký tự |
| `BR-015-05` | Tổng hợp hồ sơ chỉ trả điểm trung bình + số lượt cho người có quyền xem hồ sơ người nhận; ẩn danh tính người chấm và chi tiết lượt thuê |
| `BR-015-06` | Chỉ `OWNER`/`RENTER` là bên tham gia chính booking đó (`isActive = true`) được gửi đánh giá; `ADMIN` và người ngoài không được chấm |

## 4. Hợp đồng API — `Đề xuất (chưa phê duyệt)`

Tất cả route đều bọc `withApi()`, dùng chuẩn `{ "data": ... }` khi thành công
và `{ "error": "...", "code": "ERR-..." }` khi lỗi
([api-contract.md](../architecture/api-contract.md) §1).

### 4.1 `POST /api/bookings/:id/reviews` — Gửi đánh giá cho một lượt thuê

- **Vai trò & xác thực:** `OWNER` hoặc `RENTER` đã đăng nhập, đối chiếu
  `isActive = true` từ PostgreSQL (`requireRole` + kiểm tra tài khoản hoạt động).
- **Path param:** `id` — số nguyên dương (`bookingId`).
- **Request body (JSON, Zod `.strict()`):**

```json
{
  "rating": 5,
  "comment": "Thiết bị đúng mô tả, giao trả đúng hẹn."
}
```

  - `rating`: bắt buộc, số nguyên (`Number.isInteger`), `1 <= rating <= 5`.
  - `comment`: tùy chọn (`string | null`), tự `trim()`, chuỗi rỗng lưu `null`, tối đa 500 ký tự.
  - **Không nhận** `authorId`, `targetId`, `revieweeId`, `bookingId` trong body; nếu client cố tình gửi trường lạ → `400 ERR-USR-005`.
- **Xử lý phía máy chủ (trong transaction):**
  1. Kiểm tra `booking` tồn tại (không tồn tại → `404 ERR-USR-004`).
  2. Kiểm tra người gọi là `booking.renterId` hoặc `booking.item.ownerId` (không phải → `403 ERR-USR-008`).
  3. Tự xác định `targetId`:
     - Nếu `authorId === booking.renterId` → `targetId = booking.item.ownerId`.
     - Nếu `authorId === booking.item.ownerId` → `targetId = booking.renterId`.
  4. Kiểm tra điều kiện quyết toán (`BR-015-02`):
     - `booking.status` phải là `CLOSED` hoặc `RESOLVED`.
     - Không có `DamageClaim` nào của booking đang `OPEN` hoặc `UNDER_REVIEW`.
     - Số dư cọc `SUM(DEPOSIT_HELD) - SUM(RELEASE + DEDUCT + VOID)` trên `DepositLedger` phải bằng `0` (nếu `booking.depositVnd = 0` thì tổng đều bằng `0`, hợp lệ).
     - Không đạt bất kỳ điều kiện nào → `409 ERR-USR-026`.
  5. Chèn `Review (bookingId, authorId, targetId, rating, comment)`; nếu vi phạm `UNIQUE (bookingId, authorId)` (kể cả tương tranh) → `409 ERR-USR-027`.
  6. Ghi `AuditLog ("review.create")` không chứa nội dung nhạy cảm vượt phạm vi.
- **Response `201 Created`:**

```json
{
  "data": {
    "id": 42,
    "bookingId": 107,
    "rating": 5,
    "comment": "Thiết bị đúng mô tả, giao trả đúng hẹn.",
    "createdAt": "2026-12-19T08:00:00.000Z"
  }
}
```

### 4.2 `GET /api/users/:id/review-summary` — Xem điểm trung bình và số lượt tổng hợp trên hồ sơ

- **Vai trò & xác thực:** người dùng đã đăng nhập (`OWNER`, `RENTER`, `ADMIN`)
  còn hoạt động (`isActive = true`). Chưa đăng nhập → `401 ERR-SYS-003`; tài khoản
  bị khóa → `403 ERR-USR-011`.
- **Path param:** `id` — số nguyên dương (`targetUserId`).
- **Kiểm tra quyền xem hồ sơ người nhận (§5):** nếu người gọi không có quyền xem
  hồ sơ của `targetUserId` → `403 ERR-USR-008`; nếu `targetUserId` không tồn tại
  (hoặc bị khóa khi người gọi không phải `ADMIN`) → `404 ERR-USR-004`.
- **Truy vấn tổng hợp:** `SELECT COUNT(*), AVG("rating") FROM "Review" WHERE "targetId" = $1`.
- **Response `200 OK`:**

```json
{
  "data": {
    "targetUserId": 7,
    "averageRating": 4.5,
    "reviewCount": 2
  }
}
```

  - Khi `reviewCount === 0`: `averageRating` là `null`.
  - Khi `reviewCount > 0`: `averageRating` là số thực làm tròn 1 chữ số thập phân (ví dụ `4.5`).
  - **Cam kết quyền riêng tư (`BR-015-05`):** response **tuyệt đối không** chứa
    danh sách đánh giá, `authorId`, tên/email người chấm, `comment`, `bookingId`,
    `itemId` hay thời điểm từng lượt thuê.

### 4.3 `GET /api/bookings/:id/review-status` — Trạng thái đánh giá của chính người gọi (hỗ trợ UI form)

- **Vai trò:** `OWNER` (chủ thiết bị của booking) hoặc `RENTER` (người thuê của booking).
- **Mục đích:** giúp giao diện chi tiết lượt thuê biết có hiển thị biểu mẫu gửi
  đánh giá hay trạng thái "Bạn đã gửi đánh giá" mà **không** lộ việc đối phương
  đã chấm bao nhiêu sao.
- **Response `200 OK`:**

```json
{
  "data": {
    "bookingId": 107,
    "canReview": true,
    "hasReviewed": false,
    "ineligibleReason": null
  }
}
```

  - Khi đã gửi: `canReview: false, hasReviewed: true`.
  - Khi chưa đủ điều kiện quyết toán: `canReview: false, hasReviewed: false, ineligibleReason: "ERR-USR-026"`.

### 4.4 Bảng mã lỗi đề xuất bổ sung (chờ duyệt `#311`)

| Mã lỗi | HTTP | Khi nào | Thông điệp tiếng Việt |
| --- | :-: | --- | --- |
| `ERR-USR-026` | `409` | Lượt thuê chưa `CLOSED`/`RESOLVED`, còn khiếu nại mở hoặc số dư cọc trên `DepositLedger` khác 0 | Lượt thuê chưa hoàn tất quyết toán nên chưa thể đánh giá. |
| `ERR-USR-027` | `409` | Người gọi đã gửi đánh giá cho `bookingId` này rồi (`UNIQUE (bookingId, authorId)`) | Bạn đã gửi đánh giá cho lượt thuê này rồi. |

Các mã có sẵn tái sử dụng: `ERR-USR-005` (`400` sai `rating`/`comment`/payload),
`ERR-SYS-003` (`401` chưa đăng nhập/hết phiên), `ERR-USR-011` (`403` tài khoản
bị khóa), `ERR-USR-008` (`403` sai vai/không phải bên tham gia/không có quyền
xem hồ sơ), `ERR-USR-004` (`404` không tìm thấy booking hoặc hồ sơ khả dụng).

## 5. Quy tắc phân quyền — `Đề xuất (chưa phê duyệt)`

Kiểm tra quyền thực hiện ở server (`requireRole` + kiểm tra sở hữu/quan hệ trong
PostgreSQL); ẩn nút trên UI không phải là biện pháp bảo mật.

| Hành động | Owner | Renter | Admin | Khách chưa đăng nhập |
| --- | :-: | :-: | :-: | :-: |
| `POST /api/bookings/:id/reviews` | Chỉ booking thuộc thiết bị của mình (`isActive = true`) | Chỉ booking của mình (`isActive = true`) | Không (`403 ERR-USR-008`) | Không (`401 ERR-SYS-003`) |
| `GET /api/bookings/:id/review-status` | Chỉ booking thuộc thiết bị của mình | Chỉ booking của mình | Không (`403 ERR-USR-008`) | Không (`401 ERR-SYS-003`) |
| `GET /api/users/:id/review-summary` | Chính mình; Owner có tin `ACTIVE`; Renter từng/đang đặt thiết bị của mình | Chính mình; Owner có tin `ACTIVE`; Owner của thiết bị mình từng/đang đặt | Có (mọi tài khoản) | Không (`401 ERR-SYS-003`) *(xem Q16 nếu nhóm muốn nhúng vào `GET /api/items/[id]`)* |

**Ghi chú Q16 cần nhóm chốt trước `#312`:** Nếu nhóm muốn hiển thị điểm trung
bình + số lượt của chủ thiết bị cho khách chưa đăng nhập ngay trên trang chi
tiết tin công khai (`/items/[id]`), điểm tổng hợp `{ averageRating, reviewCount }`
sẽ chỉ được nhúng chọn lọc vào `GET /api/items/[id]` cho chủ tin `ACTIVE` (vẫn
không lộ danh tính người chấm hay chi tiết lượt thuê); endpoint
`GET /api/users/:id/review-summary` vẫn yêu cầu đăng nhập và kiểm tra quyền xem
hồ sơ.

## 6. Bản phác thảo giao diện — `Đề xuất (chưa phê duyệt)`

Giao diện tuân thủ `AppShell`, `.page-width`, token trong `globals.css` và
primitives trong `src/components/ui`.

### 6.1 Biểu mẫu gửi đánh giá (nhúng trong màn hình chi tiết lượt thuê `/bookings`, `/requests` hoặc `/bookings/[id]/handover`)

```text
┌────────────────────────────────────────────────────────────────────┐
│ Đánh giá lượt thuê #107 — Sony FX3                                 │
│ Trạng thái: Đã đóng & quyết toán cọc (CLOSED)                      │
│                                                                    │
│ Đối tượng đánh giá: [Chủ thiết bị / Người thuê] (máy chủ xác định) │
│                                                                    │
│ Số sao đánh giá * (bắt buộc, chọn 1–5 bằng chuột hoặc bàn phím):   │
│   ( ) 1 ★   ( ) 2 ★   ( ) 3 ★   ( ) 4 ★   (•) 5 ★                  │
│                                                                    │
│ Nhận xét (tùy chọn, tối đa 500 ký tự):                             │
│ ┌────────────────────────────────────────────────────────────────┐ │
│ │ Thiết bị đúng mô tả, giao trả đúng hẹn.                        │ │
│ └────────────────────────────────────────────────────────────────┘ │
│                                                        42 / 500    │
│                                                                    │
│ [ Gửi đánh giá ]                                                   │
│                                                                    │
│ Trạng thái khác:                                                   │
│ • Chưa quyết toán: ẩn nút gửi, hiện ghi chú                        │
│   "Chỉ có thể đánh giá sau khi lượt thuê đã hoàn tất quyết toán."  │
│ • Đã gửi xong: thay biểu mẫu bằng huy hiệu                         │
│   "Bạn đã gửi đánh giá cho lượt thuê này." (không cho sửa/gửi lại) │
│ • Lỗi API (ERR-USR-026/027/005): giữ dữ liệu nhập, hiện thông báo. │
└────────────────────────────────────────────────────────────────────┘
```

### 6.2 Phần tổng hợp điểm/số lượt trên hồ sơ người dùng (và thẻ hồ sơ đối tác khi được phép xem)

```text
┌────────────────────────────────────────────────────────────────────┐
│ Hồ sơ người dùng — Nguyễn Văn A (Owner)                            │
│                                                                    │
│ Uy tín đánh giá tổng hợp                                           │
│ ┌────────────────────────────────────────────────────────────────┐ │
│ │  ★ 4.5 / 5   ·   Dựa trên 12 lượt đánh giá đã quyết toán       │ │
│ │  (Chỉ hiển thị điểm tổng hợp; ẩn danh tính người chấm và       │ │
│ │   chi tiết từng lượt thuê để bảo vệ quyền riêng tư.)           │ │
│ └────────────────────────────────────────────────────────────────┘ │
│                                                                    │
│ Trường hợp chưa có đánh giá (reviewCount = 0):                     │
│   "Chưa có đánh giá nào (0 lượt)."                                 │
└────────────────────────────────────────────────────────────────────┘
```

## 7. Thiết kế dữ liệu và kế hoạch chuyển đổi (Migration Plan) — `Đề xuất (chưa phê duyệt)`

> [!WARNING]
> **Chưa sửa `prisma/schema.prisma` và chưa tạo file migration thật trong PR
> `#311`.** Mọi thay đổi schema bên dưới chỉ được áp dụng ở `#312` sau khi PR
> Contract này được duyệt và DB OWNER ký xác nhận.

### 7.1 Thay đổi đề xuất trên `prisma/schema.prisma` (dành cho `#312`)

1. Trên model `Review`:
   - Bỏ `@unique` trên `bookingId`.
   - Thêm cột `targetId Int` và quan hệ `target User @relation("ReviewTarget", fields: [targetId], references: [id], onDelete: Restrict)`.
   - Đổi quan hệ tác giả thành `author User @relation("ReviewAuthor", fields: [authorId], references: [id], onDelete: Restrict)`.
   - Thêm ràng buộc duy nhất ghép: `@@unique([bookingId, authorId])`.
   - Thêm chỉ mục phục vụ tổng hợp hồ sơ: `@@index([targetId])`.
2. Trên model `Booking`:
   - Đổi `review Review?` → `reviews Review[]`.
3. Trên model `User`:
   - Đổi `reviews Review[]` → `reviewsAuthored Review[] @relation("ReviewAuthor")` và `reviewsReceived Review[] @relation("ReviewTarget")`.

### 7.2 Kế hoạch chuyển đổi dữ liệu (Migration) — **Giữ toàn bộ bản ghi cũ**

Migration SQL ở `#312` (ví dụ `YYYYMMDDHHMMSS_mutual_review_contract`) thực hiện
trong một transaction nguyên tử theo đúng 6 bước để **không mất bất kỳ bản ghi
`Review` cũ nào**:

1. **Kiểm tra tiền điều kiện dữ liệu cũ (fail-fast, không xóa dòng):**
   - Kiểm tra không có bản ghi `Review` cũ nào vi phạm `rating < 1 OR rating > 5`; nếu có → `RAISE EXCEPTION` để DB OWNER xử lý thủ công trước khi chạy migration.
   - Kiểm tra mọi bản ghi `Review` cũ đều có `authorId` khớp `Booking.renterId` hoặc `Item.ownerId`; nếu có dòng mồ côi → `RAISE EXCEPTION`.
2. **Thêm cột `targetId` tạm thời cho phép `NULL`:**
   ```sql
   ALTER TABLE "Review" ADD COLUMN "targetId" INTEGER;
   ```
3. **Backfill `targetId` cho 100% bản ghi cũ (bảo toàn toàn bộ dữ liệu lịch sử):**
   ```sql
   UPDATE "Review" AS r
   SET "targetId" = CASE
     WHEN r."authorId" = b."renterId" THEN i."ownerId"
     WHEN r."authorId" = i."ownerId" THEN b."renterId"
   END
   FROM "Booking" AS b
   JOIN "Item" AS i ON i."id" = b."itemId"
   WHERE r."bookingId" = b."id"
     AND r."targetId" IS NULL;
   ```
   Kiểm tra lại không còn dòng `Review` nào có `"targetId" IS NULL`; nếu còn → `RAISE EXCEPTION`.
4. **Siết ràng buộc `NOT NULL`, khóa ngoại và chỉ mục:**
   ```sql
   ALTER TABLE "Review" ALTER COLUMN "targetId" SET NOT NULL;
   ALTER TABLE "Review"
     ADD CONSTRAINT "Review_targetId_fkey"
     FOREIGN KEY ("targetId") REFERENCES "User"("id")
     ON DELETE RESTRICT ON UPDATE CASCADE;
   CREATE INDEX "Review_targetId_idx" ON "Review"("targetId");
   ```
5. **Đổi ràng buộc duy nhất sang hai chiều (`UNIQUE (bookingId, authorId)`):**
   ```sql
   DROP INDEX "Review_bookingId_key";
   CREATE UNIQUE INDEX "Review_bookingId_authorId_key" ON "Review"("bookingId", "authorId");
   ```
6. **Thêm ràng buộc kiểm tra điểm số và chống tự chấm ở tầng DB:**
   ```sql
   ALTER TABLE "Review"
     ADD CONSTRAINT "Review_rating_range_check"
     CHECK ("rating" BETWEEN 1 AND 5);
   ALTER TABLE "Review"
     ADD CONSTRAINT "Review_author_target_diff_check"
     CHECK ("authorId" <> "targetId");
   ```
   *(Tùy chọn tăng cường ở `#312` do DB OWNER duyệt: bổ sung trigger `BEFORE INSERT OR UPDATE ON "Review"` kiểm tra `authorId`/`targetId` là đúng cặp `(Booking.renterId, Item.ownerId)` và chặn `UPDATE`/`DELETE` để giữ lịch sử đánh giá append-only.)*

**Đánh giá tương thích & rollback:**

- Mọi bản ghi `Review` cũ (nếu có) vốn đã thỏa `UNIQUE (bookingId)` nên chắc chắn thỏa `UNIQUE (bookingId, authorId)` và được giữ nguyên 100%.
- Không chạy `migrate reset`, không `TRUNCATE` hay `DELETE` dữ liệu.
- Nếu cần rollback sau khi chưa phát sinh cặp review thứ 2 trên cùng booking: xóa 2 `CHECK`, đổi lại index `Review_bookingId_key`, xóa `targetId`. Nếu đã có booking có 2 review, không rollback tự động mà giữ nguyên dữ liệu theo nguyên tắc bảo toàn lịch sử (`E-R7`).

## 8. Kiểm thử bắt buộc cho `#312` và `#313`

| AC | Kiểm thử | Tầng |
| --- | --- | --- |
| `AC-015-01`, `02` | Đánh giá hai chiều trên booking `CLOSED` và `RESOLVED` (số dư cọc = 0) | Vitest + PostgreSQL |
| `AC-015-03` | Booking `DEPOSIT_HELD`/`APPROVED`/`PICKED_UP`/`RETURNED`/`CANCELLED` hoặc còn số dư cọc / claim mở → `ERR-USR-026` | Vitest + PostgreSQL |
| `AC-015-04` | Gửi trùng tuần tự và gửi đồng thời 2 request cùng `(bookingId, authorId)` → đúng 1 thành công, 1 trả `ERR-USR-027` | Vitest + PostgreSQL (tương tranh thật) |
| `AC-015-05` | Gửi kèm `targetId`/`authorId` giả mạo → bị từ chối/không tin client; DB lưu đúng `targetId` đối phương | Vitest + PostgreSQL |
| `AC-015-06` | `rating` = `0`, `6`, `4.5`, `"5"`; `comment` > 500 ký tự → `400 ERR-USR-005`; SQL insert trực tiếp `rating = 0`/`6` bị `CHECK` chặn | Vitest + PostgreSQL (`schema-integrity`) |
| `AC-015-07` | `GET /api/users/:id/review-summary` trả đúng `averageRating`/`reviewCount` và **không** có bất kỳ field `authorId`/tên/`bookingId`/`comment` nào | Vitest + PostgreSQL |
| `AC-015-08` | Khách, tài khoản khóa, `ADMIN` gửi review, người ngoài gọi review hoặc xem hồ sơ không đủ quyền → `401`/`403` | Vitest + PostgreSQL |
| Migration | Chạy migration trên DB có sẵn bản ghi `Review` cũ → 100% bản ghi cũ được giữ và backfill đúng `targetId` | Vitest + PostgreSQL |
| Hành trình E2E | Booking `CLOSED` → Renter chấm Owner → Owner chấm Renter → xem hồ sơ thấy điểm trung bình & số lượt tổng hợp | Playwright (desktop + mobile) |

## 9. Tác động tới task khác

- **`#312` (`E4-F9-T2`):** cập nhật `prisma/schema.prisma`, tạo migration theo §7, cập nhật `docs/architecture/database-design.md` + `src/lib/error-catalog.ts` (`ERR-USR-026`, `ERR-USR-027`), triển khai Zod schema, repository, service và 3 API routes ở §4, viết test tích hợp & `schema-integrity`.
- **`#313` (`E4-F9-T3`):** triển khai biểu mẫu đánh giá & khối tổng hợp hồ sơ ở §6, cập nhật dữ liệu mẫu `src/db/seed.ts` (nếu cần cho demo), viết kiểm thử Playwright trên desktop và mobile.

## 10. Phê duyệt cần có trước khi lập trình `#312` và `#313`

| Phần duyệt | Người duyệt | Trạng thái |
| --- | --- | :-: |
| Phạm vi mở lại `US-015` (P1) và Q16 (§1, §5) | Cả nhóm (4 cặp) | ☐ |
| Đặc tả 9 phần `US-015`, AC/BR và mã lỗi `ERR-USR-026/027` (§3, §4.4) | P3 — Quốc Anh / PO | ☐ |
| Thiết kế dữ liệu `Review` (`UNIQUE (bookingId, authorId)`, `targetId`, `CHECK`) và kế hoạch migration giữ dữ liệu cũ (§7) | DB OWNER — Lê Anh Dũng | ☐ |
| Hợp đồng API, phân quyền và quyền riêng tư tổng hợp (§4, §5) | Pod A / Pod C | ☐ |
| Kiểm tra độc lập khả năng kiểm thử từng AC (§3, §8) | Pod D (QA) — Trung Anh | ☐ |
