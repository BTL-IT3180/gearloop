# GearLoop — Hợp đồng API, luồng xử lý và mã lỗi

**Diagrams:** [Index](./diagrams/README.md) · [Authentication](./diagrams/sequence-authentication-authorization.svg) · [Concurrent booking](./diagrams/sequence-concurrent-booking.svg) · [Pickup and return](./diagrams/sequence-pickup-return.svg) · [Damage claim resolution](./diagrams/sequence-damage-claim-resolution.svg).

Hợp đồng phản hồi, quy tắc `withApi`/`AppError`, bảng mã lỗi, bảng trạng thái endpoint, các luồng nghiệp vụ phức tạp (xác thực, đặt lịch, nhả cọc, khiếu nại), quy tắc sổ cọc, validation dùng chung, mã lỗi chưa áp dụng và hợp đồng thông báo.

Nguồn: hợp nhất từ hai tài liệu trước đợt tái cấu trúc — `backend-flows.md` và `error-contract.md` (đã xóa khỏi repo sau hợp nhất; xem git history); bảng trạng thái endpoint từ README.md mục API; đối chiếu `src/lib/`, `src/server/` thực tế ngày 12/11/2026.

---

Tên gọi **Owner** / **Renter** tương ứng role kỹ thuật `OWNER` / `RENTER`.
Payload API và lời gọi `requireRole()` dưới đây dùng đúng giá trị enum hiện tại.

## 1. Hợp đồng phản hồi (mirror template)

Thành công: `{ "data": <kết quả> }` — thất bại:
`{ "error": "<thông điệp tiếng Việt>", "code": "ERR-USR-xxx hoặc ERR-SYS-xxx" }`.
Field `error` là chuỗi; `code` được bổ sung theo Task 5 (#64). Kiểu dùng chung:
`ApiResponse<T>` trong `src/lib/api-response.ts`.

`src/lib/error-catalog.ts` chứa 27 mã ERR-USR và 3 mã ERR-SYS (gồm 24 mã nền từ Phụ lục B4 của
[gearloop_user_story_specs.md](../user-stories/gearloop_user_story_specs.md) cùng các mã bổ sung `ERR-USR-025` cho US-016 và `ERR-USR-026`/`ERR-USR-027` cho US-015);
trong đó 2 mã đang pending (xem mục 10). Thông điệp nằm trong repo; HTTP status
là mapping tích hợp sẵn của catalog.

### 1.1. Quy tắc withApi và AppError

- Mọi route handler bọc bằng `withApi()` (`src/server/api/withApi.ts`): handler
  chỉ trả data; `AppError` → JSON `{ error, code }` kèm đúng mã HTTP.
- Service ném `new AppError("ERR-USR-010")` — **không** truyền
  `(status, message)` hoặc thông điệp tự viết; thông điệp và HTTP status lấy từ
  cùng catalog, không nhận chuỗi lỗi tùy ý.
- Helper `unauthorized()` / `forbidden()` (`src/server/errors.ts`) phục vụ guard
  `requireRole` hiện có, không thay đổi điều kiện kiểm tra quyền. Helper chuỗi
  cũ không còn caller (`badRequest`/`notFound`/`conflict`) được thay bằng
  `AppError(code)`; domain tương lai phải dùng đúng mã theo ngữ cảnh.
- `ERR-USR-005` cần nhãn trường do lập trình viên định nghĩa:
  `new AppError("ERR-USR-005", ["Tiêu đề", "Ảnh"])`. Không đưa giá trị người
  dùng hoặc raw Zod issue vào thông điệp.
- Lỗi chưa phân loại → log marker server không chứa exception/input thô (có thể
  chứa secret), trả HTTP 500 với `ERR-SYS-001` và thông điệp chuẩn. Không tự
  ánh xạ mọi lỗi Prisma thành conflict; service phải xác định ngữ cảnh và retry
  toàn transaction khi phù hợp. `ZodError` ngoài helper validation cũng là lỗi
  hệ thống 500 — không nhầm lỗi dữ liệu nội bộ/output với input của người dùng.
- Ngoại lệ health: `GET /api/health` giữ
  `{ data: { ok: true, db: "up" | "down" } }`; `db: "down"` vẫn là trạng thái
  chẩn đoán hiện có.
- Ngoại lệ Auth.js: `GET/POST /api/auth/[...nextauth]` dùng trực tiếp handlers của
  Auth.js (`src/features/auth/auth.ts`), không bọc `withApi()`; định dạng phản hồi,
  redirect và cookie tuân theo giao thức Auth.js. Riêng trường hợp ghi thu hồi phiên
  ở `POST /api/auth/signout` gặp lỗi hệ thống sẽ trả JSON
  `{ error, code: "ERR-SYS-001" }` (HTTP 500).
- Ngoại lệ dữ liệu nhị phân / tải tệp (`/api/uploads/condition-photos`):
  - `POST /api/uploads/condition-photos` nhận `multipart/form-data` (`file` nhị phân
    + `capturedAt`, không nhận JSON body) và trả JSON chuẩn `{ data }` qua `withApi()`.
  - `GET /api/uploads/condition-photos/:filename` không bọc `withApi()`: khi thành
    công trả trực tiếp luồng dữ liệu nhị phân của ảnh (`Content-Type: image/jpeg`
    hoặc `image/png`, `X-Content-Type-Options: nosniff`,
    `Cache-Control: private, max-age=31536000, immutable`); chỉ khi lỗi mới trả
    JSON `{ error, code }`.

## 2. Bảng mã lỗi → HTTP

| HTTP | Khi nào | Ví dụ mã lỗi |
| --- | --- | --- |
| `400` | Input sai thiếu/sai kiểu, khoảng ngày không hợp lệ | ERR-USR-003; ERR-USR-010 khi input login sai cấu trúc |
| `401` | Phiên thiếu/hỏng/hết hạn; thông tin đăng nhập sai | ERR-SYS-003; ERR-USR-010 sau kiểm tra thông tin xác thực |
| `403` | Sai vai trò/không sở hữu; tài khoản bị khóa | ERR-USR-008; ERR-USR-011 |
| `404` | Thiết bị không khả dụng | ERR-USR-004 |
| `409` | Vi phạm trạng thái / trùng dữ liệu / tương tranh | ERR-USR-001; ERR-SYS-002 |
| `500` | Lỗi chưa phân loại | ERR-SYS-001 |

## 3. Xác thực (S1 — đã triển khai)

```
GET /login
  → chưa đăng nhập: hiển thị login form; đã đăng nhập: redirect /
loginAction (Server Action) { email, password }
  → validate loginSchema → Auth.js Credentials → SELECT user → bcrypt.compare
  → sai / không tồn tại → cùng thông điệp ERR-USR-010
  → đúng → Auth.js tạo JWT session cookie; role được nạp lại từ DB
logoutAction (Server Action)
  → ghi ID của phiên vào RevokedAuthSession → Auth.js signOut → xóa session cookie
```

Cookie: `httpOnly; SameSite=Lax; Secure (production)`, session tối đa 8 giờ (ADR-008).
Role không lấy từ form hoặc dữ liệu do client gửi; Auth.js kiểm tra lại user
đang hoạt động và role từ PostgreSQL. Không lưu `passwordHash` vào session.
Mỗi lần đăng nhập cấp một ID ngẫu nhiên giữ nguyên khi JWT được làm mới.
Auth.js từ chối ID đã thu hồi và JWT cũ thiếu ID. Cả Server Action lẫn
`POST /api/auth/signout` phải ghi thu hồi trước khi trả về đăng xuất thành công.
Các phiên khác của cùng tài khoản giữ hiệu lực.
Auth.js handlers được wire tại `/api/auth/[...nextauth]`; không có API route
riêng cho login/logout. Chi tiết quyết định: [ADR-002](./adrs/002-auth.md).

**AC-001-04 (issue #82):** Tài khoản bị khóa nhập đúng mật khẩu nhận
`ERR-USR-011` trước khi có phiên. Nếu nhập sai mật khẩu, hệ thống trả
`ERR-USR-010`. Quy tắc này cập nhật phần lỗi tài khoản bị khóa trong ADR-002.

## 4. Đặt lịch (S2) — luồng nhiều bước nhất

```
POST /api/bookings { itemId, startDate, endDate }
  1. requireRole(RENTER), validate: endDate >= startDate, trong tương lai
  2. Tính totalVnd từ rate_tiers (khoảng ngày áp tier nào) — snapshot;
     tự áp dụng voucher 10% chưa dùng (nếu có), chỉ cho Renter nhận voucher,
     giảm làm tròn xuống đến VND nguyên, depositVnd không đổi
     [ĐỀ XUẤT US-016 #314: thêm voucherId?: number | null — không gửi thì
      không dùng phiếu; phiếu sai/đã dùng → ERR-USR-025]
  3. Tính depositVnd = replacement_value_vnd × percent / 100 (≤ deposit_cap_percent)
  4. prisma.$transaction:
       a. INSERT Booking (REQUESTED, snapshot tiền)
       b. UPDATE CalendarDay SET kind='BOOKED', bookingId=...
          WHERE itemId=... AND date BETWEEN from AND to AND kind='FREE'
          — số dòng cập nhật phải bằng đủ số ngày thuê; thiếu → AppError 409
            "Khung ngày đã có người đặt", rollback cả booking và các ngày đã chiếm
       c. Khóa ngoại ghép bảo đảm lịch và booking cùng item; CHECK/trigger
          kiểm tra kind/bookingId và ngày lịch trong khoảng thuê
       d. INSERT DepositLedger (DEPOSIT_HELD, depositVnd, "Giữ cọc lúc đặt")
          — bỏ qua bút toán nếu depositVnd = 0
       e. UPDATE Booking SET status='DEPOSIT_HELD' (đã hoàn tất bước giữ cọc)
       f. Ghi snapshot voucher vào Booking và đánh dấu voucher đã dùng
       g. INSERT AuditLog ("booking.create")
  5. Bất kỳ bước nào ném lỗi → rollback toàn bộ. Unique chỉ chặn dòng lịch
     trùng, không tự tạo SELECT FOR UPDATE và không chặn UPDATE ghi đè.
  6. Owner duyệt: DEPOSIT_HELD → APPROVED; không ghi thêm DEPOSIT_HELD.
```

Ràng buộc DB tương ứng: [database-design.md](./database-design.md).

> **Trạng thái phê duyệt cách tính tiền cọc và ADR-010:**
> - **Cách tính tiền cọc (giá trị thay thế `replacement_value_vnd` vs giá thuê):** mã nguồn hiện tại tính theo `% replacement_value_vnd` (theo Q1 trong `docs/planning/backlog.md`), tuy nhiên chưa có biên bản phê duyệt chính thức trong repository — **Trạng thái:** Chờ xác nhận · **Người phê duyệt:** `[Cần xác nhận người phê duyệt]` · **Ngày quyết định:** `[Cần xác nhận ngày quyết định]`.
> - **Chính sách voucher và hoàn tiền thuê mô phỏng ([ADR-010](./adrs/010-cancellation-compensation.md)):** **Trạng thái:** Đề xuất, chờ phê duyệt · **Người phê duyệt:** `[Cần xác nhận người phê duyệt]` · **Ngày quyết định:** `[Cần xác nhận ngày quyết định]`.

Owner hủy booking đã duyệt sẽ phát voucher 10% cho lượt đặt kế tiếp của Renter;
voucher được hiển thị trong danh sách đơn thuê và tự áp dụng cho yêu cầu kế tiếp.
Nếu yêu cầu đó bị từ chối/hủy trước khi nhận thiết bị, voucher trở lại trạng thái
chưa dùng. Hoàn tiền thuê được lưu là khoản theo chính sách mô phỏng trong
`Booking.rentalRefundPolicyVnd` và `AuditLog`; không có chuyển tiền thực khi chưa
có PSP. Renter hủy booking đã duyệt trên 48 giờ trước giờ nhận được ghi khoản mô
phỏng 100% `totalVnd`; hủy trong vòng 48 giờ chỉ hoàn cọc theo Q5.

## 5. Nhả cọc tự động (S2)

Cron nền chạy mỗi phút và gọi service tất toán; việc mở trang Tiền cọc không
kích hoạt xử lý tài chính. Service chọn các booking `RETURNED` đã qua ít nhất
`claim_window_hours` (mặc định 48 giờ) kể từ `returnedAt` và chưa có khiếu nại,
sau đó khóa booking và đọc lại điều kiện trong transaction. Cùng một transaction
ghi bút toán `RELEASE`,
ghi `AuditLog("ledger.auto_release", actorId=null)`, chuyển booking sang
`CLOSED` và gửi `NTF-009` cho cả chủ đồ và người thuê. Booking có cọc bằng
0 được đóng và ghi nhật ký, không phát sinh bút toán hay thông báo hoàn cọc.
Cron route `/api/cron/deposits` yêu cầu header `Authorization: Bearer <CRON_SECRET>`;
giá trị secret phải được cấu hình trong môi trường deploy. Lịch Vercel Cron mỗi
phút yêu cầu gói Vercel Pro; thời điểm chạy thực tế phụ thuộc độ trễ của
Vercel Cron.
Lịch sử đọc trong một transaction `RepeatableRead` để người thuê và chủ thiết bị
thấy snapshot nhất quán.

`returnedAt` do DB ghi một lần khi status chuyển sang RETURNED, không cho client
gán hoặc sửa lại. Các cập nhật booking/ledger sau đó không dịch mốc này. Mốc thời
gian được ghi UTC.

### 5.1. Giao nhận & biên bản tình trạng thiết bị (US-010 / US-011)

- **Upload ảnh thực tế (`POST /api/uploads/condition-photos`):** nhận `multipart/form-data` (`file` + `capturedAt`), kiểm tra user `RENTER`/`OWNER` đang hoạt động, kiểm tra kích thước ≤ 5 MB, MIME `image/jpeg`/`image/png` khớp magic bytes và `capturedAt` ISO-8601 hợp lệ (không vượt quá hiện tại + 10 phút), lưu ảnh và trả URL `/api/uploads/condition-photos/:filename` (phục vụ qua `GET` yêu cầu đăng nhập, `X-Content-Type-Options: nosniff`). Không thu thập hay lưu tọa độ GPS (E-R6).
- **Nhận đồ (`POST /api/bookings/:id/pickup`, `RENTER`):** trong transaction `Serializable`, kiểm tra quyền sở hữu `booking.renterId`, kiểm tra trạng thái nguồn `APPROVED` (sai trạng thái → `ERR-USR-016`), kiểm tra đủ toàn bộ mục checklist theo danh mục, ghi chú bắt buộc khi chọn `NOT_OK`, `1..10` ảnh hợp lệ và `capturedAt` (thiếu/sai → `ERR-USR-013`). Ảnh hợp lệ chỉ là URL `/api/uploads/condition-photos/<uuid>.jpg|png` do chính người gửi tải lên cho đúng lượt thuê và giai đoạn; URL ngoài (`http(s)://`) hay đường dẫn khác bị từ chối. Chuyển `APPROVED → PICKED_UP`, lưu `ConditionReport(PICKUP)` bất biến (trigger DB snapshot `labelSnapshot`/`requiredSnapshot`), ghi `AuditLog("booking.pickup")` và phát `NTF-007` cho Owner.
- **Trả đồ (`POST /api/bookings/:id/return`, `OWNER`):** trong transaction `Serializable`, kiểm tra quyền sở hữu `item.ownerId`, kiểm tra trạng thái nguồn `PICKED_UP` (sai trạng thái → `ERR-USR-017`), kiểm tra đầy đủ `ConditionReport(RETURN)` tương tự (`ERR-USR-013`). Chuyển `PICKED_UP → RETURNED` (trigger `Booking_check_links` tự ghi `returnedAt` UTC một lần để làm mốc `claim_window_hours`), lưu `ConditionReport(RETURN)` bất biến, ghi `AuditLog("booking.return")` và phát `NTF-008` cho Renter.

## 6. Xét khiếu nại và quản trị (S3 — đã triển khai)

Owner sở hữu thiết bị hoặc Renter của lượt thuê mở khiếu nại qua `POST /api/claims`
từ trang giao nhận. `conditionReportEntryId` phải trỏ đến một hạng mục `NOT_OK` của biên bản
`RETURN` thuộc cùng booking. Cần có đủ hai biên bản và số dư bằng khoản cọc
ban đầu. Booking phải ở `RETURNED` và chưa có khiếu nại. Đến mốc
`returnedAt + claim_window_hours`, yêu cầu mở trả `409 ERR-USR-012`.
`GET /api/bookings/:id/handover` cung cấp `claim` (khiếu nại hiện có hoặc
`null`) và `canOpenClaim` theo quyền, dữ liệu biên bản và thời hạn.

Khi mở khiếu nại, transaction khóa dòng booking để phối hợp với đối soát cọc, tạo
`DamageClaim` ở `OPEN`, lưu `claim.open` kèm hạng mục được dẫn chiếu và phát
`NTF-010` cho phía đối diện và Admin đang hoạt động. Booking giữ `RETURNED`
và cọc tiếp tục được giữ. Một yêu cầu mở trùng trả `409 ERR-USR-018`.

Hàng đợi `/disputes` dành cho Admin hiển thị `OPEN` và `UNDER_REVIEW`. Trang
chi tiết đặt hai biên bản `PICKUP` và `RETURN` cạnh nhau, kèm thời điểm chụp
ảnh nếu có trong nhật ký giao nhận. Thao tác bắt đầu xem xét đổi `OPEN` sang
`UNDER_REVIEW` và ghi `claim.start_review` một lần. Gửi lại yêu cầu ở trạng
thái `UNDER_REVIEW` trả cùng kết quả.

```
POST /api/admin/claims/:id/resolve { amountAwardedVnd, reason, deductPercent? }
  1. requireRole(ADMIN)
  2. Claim phải OPEN hoặc UNDER_REVIEW; có hai biên bản và cọc còn nguyên.
     Lý do sau trim ít nhất 10 ký tự (ERR-USR-023).
     Award là số VND nguyên từ 0 đến mức đang giữ. Tỷ lệ nếu gửi phải nằm
     trong [0, 100] và khớp với award làm tròn đến đồng (ERR-USR-019).
  3. Transaction khóa booking; claim → RESOLVED (resolvedById, resolvedAt).
     + booking RETURNED → RESOLVED (cũng nhận DISPUTED đã có từ trước)
     + ledger: DEDUCT nếu award dương; RELEASE nếu còn dư
     + AuditLog ghi lý do, tỷ lệ, số tiền, thời điểm và kết quả phân xử
     + NTF-011 cho Owner và Renter, kèm số tiền trừ và hoàn
```

Admin đối chiếu hai biên bản và quyết định số tiền trừ cọc. Một quyết định có
hiệu lực cho mỗi booking. Yêu cầu phân xử trùng trả
`409 ERR-USR-018`. Kết quả `RESOLVED_DEDUCT` hoặc `RESOLVED_RELEASE` nằm trong
`claim.resolve` theo số tiền thực tế bị trừ. Schema dùng `DamageClaim.RESOLVED`
cho cả hai kết quả. Quy tắc sổ cọc nằm ở mục 7, [ADR-004](./adrs/004-deposit-ledger.md) và
[ADR-009](./adrs/009-cancellation-deposit-release.md).

### 6.1. Quản trị người dùng, tin đăng, hủy khẩn cấp và nhật ký kiểm toán (Admin — đã triển khai)

Các thao tác quản trị yêu cầu vai trò `ADMIN` đang hoạt động (`isActive = true`),
được bảo vệ 2 lớp bởi `src/middleware.ts` (`/api/admin/**`) và guard ở tầng service:

- **Quản lý tài khoản:** `GET /api/admin/users` xem danh sách tài khoản, số lượt thuê đang diễn ra và vết kiểm toán gần nhất; `POST /api/admin/users/:id/lock` khóa tài khoản (`ACTIVE → LOCKED`, bắt buộc lý do ≥ 10 ký tự `ERR-USR-023`, chặn khi còn lượt thuê đang hoạt động `ERR-USR-024`, ghi `AuditLog`, phát `NTF-012`); `POST /api/admin/users/:id/unlock` mở khóa (`LOCKED → ACTIVE`, bắt buộc lý do `ERR-USR-023`, ghi `AuditLog`).
- **Quản lý tin đăng:** `GET /api/admin/items` xem danh sách tin đăng kèm lượt thuê đang diễn ra; `POST /api/admin/items/:id/suspend` tạm ẩn tin vi phạm (`ACTIVE → SUSPENDED`, bắt buộc lý do `ERR-USR-023`, chặn khi còn lượt thuê đang hoạt động `ERR-USR-020`, ghi `AuditLog`, phát `NTF-013`); `POST /api/admin/items/:id/restore` khôi phục tin (`SUSPENDED → ACTIVE`, bắt buộc lý do `ERR-USR-023`, ghi `AuditLog`).
- **Hủy khẩn cấp bởi Admin:** `POST /api/admin/bookings/:id/cancel` hủy booking trước `PICKED_UP` vì lý do an toàn sàn (bắt buộc lý do ≥ 10 ký tự `ERR-USR-023`, hoàn cọc `RELEASE`, nhả lịch `FREE`, ghi `AuditLog`).
- **Nhật ký kiểm toán:** `GET /api/admin/audit-logs` đọc `AuditLog` append-only, giữ response `{ data: AdminAuditLogView[] }`. Ngoài `scope`, `entity`, `limit` hiện có, hỗ trợ `from`/`to` (ngày UTC, gồm cả hai đầu; validation và giới hạn 90 ngày như CSV), `action` (mã chính xác), `entityType`, `q` (tối đa 200 ký tự: hành động/nhãn, đối tượng/mã, tên người thực hiện, lý do). `beforeDate` (ISO UTC) và `beforeId` (số nguyên dương) phải đi cùng nhau, đọc tiếp theo `(createdAt DESC, id DESC)` để không lặp/mất dòng cùng thời điểm. UI đọc 101 dòng, hiển thị 100, dùng dòng dư để bật Trang sau; đổi bộ lọc quay về trang đầu. CSV nhận cùng `scope`/`q` và các bộ lọc trên, xuất mọi trang; cursor chỉ áp dụng danh sách. Không thay đổi API ghi log hay schema (#443).

### 6.2. Đánh giá hai chiều sau quyết toán (US-015 / #312 — đã triển khai)

- **Gửi đánh giá (`POST /api/bookings/:id/reviews`, `201 Created`, `OWNER`/`RENTER` của booking):**
  - `authorId` lấy duy nhất từ phiên đăng nhập đã đối chiếu `isActive = true` trong PostgreSQL; máy chủ tự suy ra `targetId` là phía đối diện của booking (`renterId ↔ item.ownerId`).
  - Body JSON dùng schema Zod `.strict()` chỉ nhận `{ rating, comment? }` (`rating` nguyên `1..5`, `comment` tùy chọn ≤ 500 ký tự sau trim; chuỗi rỗng lưu `null`); gửi sai kiểu/ngoài đoạn hoặc cố ý chèn `authorId`/`targetId`/`revieweeId`/`bookingId` trả `400 ERR-USR-005`.
  - Chỉ chấp nhận khi `booking.status ∈ { CLOSED, RESOLVED }`, không còn `DamageClaim` `OPEN`/`UNDER_REVIEW` và số dư cọc trên `DepositLedger` bằng `0`; không đạt → `409 ERR-USR-026`.
  - Mỗi `(bookingId, authorId)` chỉ được gửi tối đa 1 lần (ràng buộc DB `UNIQUE ("bookingId", "authorId")`); gửi trùng tuần tự hoặc đồng thời (bắt `P2002`/`23505`) trả `409 ERR-USR-027`. Ghi `AuditLog("review.create")` trong cùng transaction; trả `{ data: { id, bookingId, rating, comment, createdAt } }`.
- **Trạng thái đánh giá của người gọi (`GET /api/bookings/:id/review-status`, `200 OK`, `OWNER`/`RENTER` của booking):**
  - Trả `{ data: { bookingId, canReview, hasReviewed, ineligibleReason } }` (`ineligibleReason` là `"ERR-USR-026"` hoặc `null`); không lộ việc đối phương đã chấm hay số sao của đối phương.
- **Tổng hợp điểm trên hồ sơ (`GET /api/users/:id/review-summary`, `200 OK`, người có quyền xem hồ sơ):**
  - Yêu cầu đăng nhập (`401 ERR-SYS-003`) và tài khoản đang hoạt động (`403 ERR-USR-011`). Không tồn tại hồ sơ hoặc hồ sơ bị khóa khi người gọi không phải `ADMIN` → `404 ERR-USR-004`.
  - Chỉ cho phép: chính chủ hồ sơ, `ADMIN`, hoặc `OWNER`/`RENTER` đang hoạt động xem hồ sơ một `OWNER` có ít nhất 1 tin `ACTIVE` hoặc có ít nhất 1 `Booking` chung với người nhận; mọi trường hợp khác → `403 ERR-USR-008`.
  - Chỉ trả `{ data: { targetUserId, averageRating, reviewCount } }` (`averageRating` làm tròn 1 chữ số thập phân hoặc `null` khi `reviewCount = 0`); tuyệt đối không trả danh tính người chấm, nhận xét hay chi tiết lượt thuê.

### 6.3. Cảnh báo tìm kiếm đã lưu (`US-014`, `E4-F8-T2`)

Chỉ dành cho `RENTER` đang hoạt động (`isActive = true`); `OWNER`/`ADMIN` hoặc
`RENTER` khác truy cập bản ghi không thuộc quyền sở hữu bị từ chối `403 ERR-USR-008`,
chưa đăng nhập trả `401 ERR-SYS-003`, tài khoản bị khóa trả `403 ERR-USR-011`.

- `POST /api/saved-search-alerts` → `201 Created`: bắt buộc `consentAccepted === true`
  (thiếu/sai → `400 ERR-USR-005`), `fromDate`/`toDate` hợp lệ dạng `YYYY-MM-DD`
  (`fromDate < hôm nay UTC` → `400 ERR-USR-002`, `toDate < fromDate` → `400 ERR-USR-003`),
  tùy chọn `query` (trim, ≤ 100 ký tự) và `categoryId` (phải tồn tại). Tối đa 20 cảnh báo
  mỗi `RENTER`. Chỉ lưu các tiêu chí được chọn (tuân thủ `E-R6`, bỏ qua mọi trường lạ),
  không giữ ngày `CalendarDay` và không phát `NTF-014` giả khi chưa có thiết bị khớp.
- `GET /api/saved-search-alerts` → `200 OK`: chỉ trả cảnh báo của chính `RENTER`
  đang đăng nhập, sắp xếp `createdAt DESC, id DESC`.
- `DELETE /api/saved-search-alerts/:id` → `200 OK` `{ "data": { "id", "unsubscribed": true } }`:
  `:id` không hợp lệ → `400 ERR-USR-005`, không tồn tại → `404 ERR-USR-004`, không phải
  chủ sở hữu → `403 ERR-USR-008`. Xóa bản ghi `SavedSearchAlert` và `SavedSearchAlertDelivery`
  liên quan (`ON DELETE CASCADE`), giữ nguyên các `Notification` `NTF-014` đã gửi trước đó.
- Khớp tự động & khử trùng lặp: service `matchSavedSearchAlertsForItem(itemId)` chỉ phát
  `NTF-014` khi `item.status = ACTIVE`, chủ đang hoạt động và **mọi** ngày trong
  `[fromDate, toDate]` đều có `CalendarDay` `kind = FREE` (thiếu 1 ngày hoặc có ngày
  `BLOCKED`/`BOOKED` đều không gửi), khóa chống trùng `UNIQUE(alertId, itemId)` trên
  `SavedSearchAlertDelivery`. Đặt thuê vẫn kiểm tra lại lịch trống (`409 ERR-USR-001`).

## 7. Quy tắc sổ cọc (DepositLedger)

- Ledger dùng số tiền **dương** (Int VND) và `eventKey` ổn định do server tạo,
  giữ nguyên khi retry — retry không sinh khóa mới.
- Cùng sự kiện phân xử dùng chung `eventKey` cho DEDUCT và RELEASE; unique
  `(bookingId, eventKey, type)` chặn ghi lại cùng loại bút toán của cùng sự kiện.
- DB từ chối: bút toán trùng, chi vượt số dư (tổng RELEASE + DEDUCT + VOID
  không vượt DEPOSIT_HELD, kể cả khi hai tác vụ dùng eventKey khác nhau) và mọi
  UPDATE/DELETE ledger (append-only).
- Từ chối yêu cầu hoặc hủy booking trước `PICKED_UP` ghi `RELEASE` bằng toàn bộ
  HOLD còn nguyên trong cùng transaction với việc đổi trạng thái. Không ghi
  `VOID` hoặc bút toán số tiền 0 cho các luồng này.
- `VOID` vẫn là loại bút toán lịch sử; nếu dùng cho nghiệp vụ khác thì số tiền
  phải bằng số dư còn lại, không ghi thêm `RELEASE` cho phần đã VOID.
- Award trong phân xử phải ≤ `booking.depositVnd` (400 nếu vượt). Kết luận
  nhóm ngày 13/11/2026: **service validate là chính** — vượt cọc → HTTP `400`
  với mã USR theo catalog (`src/lib/error-catalog.ts`). Chốt ngày 30/11/2026:
  tái sử dụng `ERR-USR-019` (tỷ lệ/mức trừ cọc không vượt 100% cọc) thay vì thêm
  mã ngoài Phụ lục B4.
- DB giữ CHECK một dòng làm lưới an toàn cho phần diễn đạt được trên một dòng
  của chính bảng `DamageClaim` (DB hiện **chưa có** CHECK này; sẽ bổ sung cùng
  migration khi pod C xác nhận).
- Ràng buộc liên bảng `amountAwardedVnd <= Booking.depositVnd` không diễn đạt
  được bằng CHECK một dòng → bị chặn gián tiếp bởi trigger sổ cọc (tổng
  `RELEASE + DEDUCT + VOID` không vượt `DEPOSIT_HELD`) và bởi service.

## 8. Bảng trạng thái endpoint

Bảng tổng hợp từ README.md mục API và các luồng ở trên; tài liệu này là nơi
sở hữu bảng. Các dòng ✅ đã được kiểm tra trong repo; các dòng 🚧 là kế hoạch
sprint, chưa tồn tại.

| Method | Đường dẫn | Vai trò | Trạng thái | Mô tả |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | công khai | ✅ | Kiểm tra app + database |
| `GET` | `/api/cron/deposits` | Vercel Cron (`CRON_SECRET`) | ✅ | Tất toán booking đến hạn, nguyên tử và có thể chạy lại an toàn |
| `GET/POST` | `/api/auth/[...nextauth]` | công khai | ✅ | Auth.js handlers |
| `GET` | `/login` | công khai | ✅ | Trang đăng nhập |
| Server Action | `loginAction` | công khai | ✅ | Đăng nhập Credentials, lỗi chung ERR-USR-010 |
| Server Action | `logoutAction` | đã đăng nhập | ✅ | Đăng xuất, xóa session |
| `POST` | `/api/auth/register` | công khai | 🚧 S1 | Đăng ký Renter/Owner |
| `GET` | `/api/me` | đã đăng nhập | 🚧 S1 | Thông tin user hiện tại |
| `GET` | `/api/admin/users` | Admin | ✅ | Danh sách tài khoản, lượt thuê đang diễn ra và vết kiểm toán gần nhất (E3-F4-T1) |
| `POST` | `/api/admin/users/:id/lock` | Admin | ✅ | Khóa tài khoản (`ACTIVE → LOCKED`), kiểm tra Q9/Q10 (`ERR-USR-023`/`ERR-USR-024`), ghi `AuditLog`, phát `NTF-012` |
| `POST` | `/api/admin/users/:id/unlock` | Admin | ✅ | Mở khóa tài khoản (`LOCKED → ACTIVE`), kiểm tra Q10 (`ERR-USR-023`), ghi `AuditLog` (không phát thông báo) |
| `GET` | `/api/admin/items` | Admin | ✅ | Danh sách tin đăng, lượt thuê đang diễn ra và vết kiểm toán gần nhất (E3-F4-T2) |
| `POST` | `/api/admin/items/:id/suspend` | Admin | ✅ | Tạm ẩn tin đăng vi phạm (`ACTIVE → SUSPENDED`), kiểm tra Q9/Q10 (`ERR-USR-020`/`ERR-USR-023`), ghi `AuditLog`, phát `NTF-013` |
| `POST` | `/api/admin/items/:id/restore` | Admin | ✅ | Bỏ ẩn tin đăng (`SUSPENDED → ACTIVE`), kiểm tra Q10 (`ERR-USR-023`), ghi `AuditLog` (không phát thông báo) |
| `GET` | `/api/admin/audit-logs` | Admin | ✅ | Nhật ký kiểm toán chỉ đọc (`AuditLog` append-only), hỗ trợ lọc `scope`, `entity`, `limit` (E3-F4-T3) |
| `GET` | `/api/admin/audit-logs/export` | Admin | 🚧 | Xuất nhật ký kiểm toán ra tệp CSV theo luồng (`text/csv` streaming), 7 cột `id,created_at,action,entity_type,entity_id,actor_id,reason`, phân trang khóa `(createdAt, id)`, lọc tối đa 90 ngày, chống công thức và rò rỉ PII (US-018 / #321, chờ duyệt Contract #320) |
| `POST` | `/api/admin/bookings/:id/cancel` | Admin | ✅ | Hủy khẩn cấp booking trước `PICKED_UP` vì lý do an toàn sàn (`ERR-USR-023`, hoàn cọc `RELEASE`, ghi `AuditLog`) |
| `GET/POST` | `/api/items` | Owner | ✅ | Danh sách thiết bị của tôi & tạo tin mới (US-002) |
| `GET` | `/api/notifications` | đã đăng nhập | ✅ | Danh sách thông báo in-app & số chưa đọc (US-006 / B3) |
| `POST` | `/api/notifications/:id/read` | đã đăng nhập (chính chủ) | ✅ | Đánh dấu đã đọc một thông báo |
| `POST` | `/api/notifications/read-all` | đã đăng nhập | ✅ | Đánh dấu đã đọc toàn bộ thông báo của user hiện tại |
| `GET` | `/api/items/mine` | Owner | ✅ | Danh sách tin của chính Owner đang đăng nhập (US-003) |
| `GET` | `/api/items/mine/:id` | Owner/Admin | ✅ | Chi tiết tin thuộc sở hữu Owner hoặc Admin (gồm `ARCHIVED`/`SUSPENDED`, **chỉ hỗ trợ `GET`**; cập nhật/lưu trữ dùng `PATCH /api/items/:id` — US-003) |
| `PATCH` | `/api/items/:id` | Owner | ✅ | Cập nhật/lưu trữ thiết bị (US-003) |
| `GET` | `/api/items/search` | công khai | ✅ | Tìm kiếm/lọc tin công khai — **ai cũng có thể gọi, không cần đăng nhập**, **không dùng `/available`** (US-004): `q`, `categoryId`, `from`, `to`, `sort=newest\|price_asc\|price_desc`, `page`, `pageSize` (1..48). Trả `{ data: { items, total, page, pageSize } }` |
| `GET` | `/api/items/[id]` | công khai | ✅ | Chi tiết tin công khai: ảnh, bậc giá, tỷ lệ cọc + số tiền cọc, khung ngày còn trống. 404 `ERR-USR-004` cho tin `ARCHIVED`/`SUSPENDED`/chủ bị khóa/không tồn tại |
| `DELETE` | `/api/items/:id` | Owner | 🚧 S1 | Xóa mềm/lưu trữ nâng cao ngoài phạm vi `PATCH` (US-003 dùng `PATCH` status `ARCHIVED`) |
| `GET/POST` | `/api/bookings` | Renter | ✅ | Danh sách đơn thuê của tôi & tạo yêu cầu đặt thuê (US-005 — transaction: booking + chiếm lịch + giữ cọc + AuditLog + NTF-001) |
| `GET` | `/api/vouchers` | Renter | ✅ | Ví voucher của tôi: `AVAILABLE`/`IN_USE`/`USED` (US-016 #315, PR `#377`) |
| `GET` | `/api/bookings/owner` | Owner | ✅ | Danh sách đơn thuê thuộc thiết bị của Owner (US-007) |
| `GET` | `/api/owner/analytics/utilization` | Owner | ✅ | Thống kê tỷ lệ sử dụng đồ theo `CalendarDay` (`from`/`to` ≤ 90 ngày, `limit` ≤ 50, không lộ dữ liệu Renter; US-017 #318/#319, PR `#381`/`#382`) |
| `POST` | `/api/bookings/:id/approve` | Owner | ✅ | Duyệt yêu cầu thuê (`DEPOSIT_HELD` → `APPROVED` + `NTF-002`, US-007) |
| `POST` | `/api/bookings/:id/reject` | Owner | ✅ | Từ chối yêu cầu thuê (`CANCELLED` + giải phóng lịch + `RELEASE` 100% cọc + `NTF-003`, US-007) |
| `POST` | `/api/bookings/:id/cancel` | Renter/Owner | ✅ | Hủy trước `PICKED_UP` (`RELEASE` 100% cọc; ghi hoàn tiền thuê mô phỏng theo Q5/E-R5; Owner hủy cấp voucher 10% + strike; `NTF-005`/`NTF-006`) |
| `GET` | `/api/bookings/:id/handover` | Renter/Owner/Admin | ✅ | Chi tiết giao nhận, checklist theo danh mục và biên bản `PICKUP`/`RETURN` (chính chủ đơn/thiết bị hoặc Admin chỉ đọc) |
| `POST` | `/api/bookings/:id/pickup` | Renter | ✅ | Hoàn thành biên bản `PICKUP` + chuyển `APPROVED → PICKED_UP` + `NTF-007` (US-010) |
| `POST` | `/api/bookings/:id/return` | Owner | ✅ | Hoàn thành biên bản `RETURN` + chuyển `PICKED_UP → RETURNED` (DB tự ghi `returnedAt`) + `NTF-008` (US-011) |
| `POST` | `/api/uploads/condition-photos` | Renter/Owner | ✅ | Tải ảnh biên bản (JPG/PNG ≤ 5MB, khớp magic bytes + `capturedAt`), trả `/api/uploads/condition-photos/:filename` |
| `GET` | `/api/uploads/condition-photos/:filename` | đã đăng nhập | ✅ | Đọc ảnh biên bản đã tải lên (`X-Content-Type-Options: nosniff`) |
| `POST` | `/api/claims` | Owner/Renter của booking | ✅ | Nhận `{ bookingId, conditionReportEntryId, amountRequestedVnd, reason }`. Trả `{ data: { id, status: "OPEN" } }` |
| `POST` | `/api/admin/claims/:id/review` | Admin | ✅ | Bắt đầu xem xét (#160). Trả `{ data: { id, status: "UNDER_REVIEW" } }`; `ERR-USR-018` nếu khiếu nại không ở hàng đợi |
| `POST` | `/api/admin/claims/:id/resolve` | Admin | ✅ | Trả `{ data: { id, status: "RESOLVED", amountAwardedVnd, amountReleasedVnd } }` |
| `POST` | `/api/bookings/:id/reviews` | Owner/Renter của booking | ✅ | Gửi đánh giá hai chiều (`201 Created`, 1–5 sao) khi booking `CLOSED`/`RESOLVED` đã quyết toán; máy chủ tự xác định người nhận (`ERR-USR-026`/`ERR-USR-027`, US-015 #312) |
| `GET` | `/api/bookings/:id/review-status` | Owner/Renter của booking | ✅ | Kiểm tra người gọi đã đánh giá hoặc đủ điều kiện đánh giá lượt thuê chưa; không lộ đánh giá của đối phương (US-015 #312) |
| `GET` | `/api/users/:id/review-summary` | Người có quyền xem hồ sơ | ✅ | Trả điểm trung bình và số lượt tổng hợp (`{ targetUserId, averageRating, reviewCount }`); không lộ danh tính người chấm hay chi tiết lượt thuê (US-015 #312) |

Lưu ý: tìm kiếm công khai (US-004) nằm ở `GET /api/items/search` — **ai cũng có thể gọi
(công khai, không cần đăng nhập)**, không phải `GET /api/items` và **không dùng `/available`**
(endpoint `/api/items/available` không tồn tại; lọc ngày trống dùng tham số `from`/`to` trên
`GET /api/items/search`). Collection `/api/items` là CRUD của Owner theo US-002/US-003
(danh sách thiết bị của tôi + tạo tin); cho US-003, `/api/items/mine` và `/api/items/mine/:id`
chỉ hỗ trợ `GET`, còn cập nhật/lưu trữ tin dùng `PATCH /api/items/:id`.

### 8.1. Hạng mục chỉ có trong cấu trúc dữ liệu (schema) — chưa phát hành

Không còn hạng mục `CalendarDayKind.BLOCKED` chưa phát hành: luồng Owner chặn/mở ngày bảo trì (`BLOCKED`) đã được triển khai qua `PATCH /api/items/:id` và `/my-items` (`#291` / PR `#372`).

Quy tắc lọc và phân trang của `/api/items/search` (#292): tin chỉ vào kết quả khi tin
`ACTIVE`, chủ đang hoạt động và, nếu có `from`/`to`, **mọi** ngày trong khoảng có dòng
`CalendarDay` `FREE`. Ngày `BLOCKED`, `BOOKED` hay chưa có dòng lịch đều loại tin, khớp với
điều kiện giữ lịch khi đặt thuê. Lọc, đếm `total`, sắp xếp và `LIMIT/OFFSET` chạy trong
một câu SQL; khi hòa giá trị sắp xếp, thứ tự phụ là `createdAt` giảm dần rồi `id` giảm dần.

```bash
curl http://localhost:4300/api/health
# {"data":{"ok":true,"db":"up"}}
```

## 9. Validation dùng chung

- Schema thuần trong `src/lib/validation/` dùng lại ở form và API Route, không
  import DB/session/Next server; helper server vẫn ở `src/server/utils/`
  (`parseInput`, `parseJsonInput`). Không chuyển sang Server Actions.
- `loginSchema` (`src/lib/validation/auth.ts`): email hợp lệ, trim email;
  password không rỗng và giữ nguyên ký tự. Không tự đặt chính sách độ dài mật
  khẩu đăng ký; không nhận role từ form login.
- `dateRangeSchema` (`src/lib/validation/date-range.ts`): chuỗi YYYY-MM-DD hợp
  lệ theo UTC, `endDate >= startDate`. Cùng ngày hợp lệ theo data model. Câu
  chữ B4 của ERR-USR-003 vẫn giữ "sau". Chưa thêm kiểm tra hôm nay/múi giờ hoặc
  chính sách cọc.
- `itemSearchQuerySchema` (`src/lib/validation/item-search.ts`): schema thuần cho
  bộ lọc công khai — `q` trim TRƯỚC khi kiểm tra độ dài, chuỗi chỉ có khoảng trắng
  được bỏ qua (không lọc từ khóa), tối đa 100 ký tự; `categoryId` số nguyên dương;
  `from`/`to` dùng lại `calendarDateSchema` của `date-range.ts` và bổ sung
  `from >= hôm nay (UTC)`; `sort` mặc định `newest`; `page`/`pageSize` mặc định
  1/12, `pageSize` tối đa 48; mã lỗi theo ngữ cảnh `ERR-USR-002` (from quá khứ),
  `ERR-USR-003` (to < from), mã mặc định cho tham số sai cấu trúc;
  `dateRangeSchema` giữ nguyên hành vi cũ.
- Form dùng `safeParse` cùng schema, giữ input khi lỗi. Schema trả thông điệp
  catalog, không dùng thông điệp tiếng Anh mặc định của Zod.
- Server dùng `parseInput(schema, input, code)` hoặc
  `parseJsonInput(req, schema, code)` **trước mọi thao tác ghi**. Code thuộc
  `ValidationErrorCode` và phải phù hợp ngữ cảnh; validation/JSON syntax trả 400.
- Ví dụ: input login sai cấu trúc dùng ERR-USR-010/400; xác thực thất bại sau
  parse dùng `new AppError("ERR-USR-010")` → 401. Ngày sai dùng ERR-USR-003/400.

## 10. Các mã lỗi chưa được áp dụng (pending)

`ActiveErrorCode` loại mã pending khỏi API TypeScript; runtime cũng chặn phát
mã pending. Có mã trong catalog không đồng nghĩa quy tắc đã được triển khai.

Ngày 30/11/2026 đã chốt Q1, Q4, Q9, Q10, Q11 (xem `docs/planning/backlog.md` §5)
và mở khóa 6 mã: `ERR-USR-006`, `ERR-USR-012`, `ERR-USR-014`, `ERR-USR-022`,
`ERR-USR-023`, `ERR-USR-024`. Còn lại 2 mã giữ `pending`:

| Mã | Lý do giữ pending (chốt 30/11/2026) |
| --- | --- |
| ERR-USR-015 | Q3 chốt không triển khai trạng thái `EXPIRED` trong phạm vi 6 tuần |
| ERR-USR-021 | Q5 chốt hủy ≤48h chỉ hiển thị cảnh báo ở UI và hoàn 100% cọc HOLD, không chặn 409 |

- Repo giữ ADMIN/OWNER/RENTER, khóa user bằng `isActive`. Mô tả B4 dùng
  CONFIRMED/REQUESTED phải đối chiếu APPROVED/DEPOSIT_HELD khi triển khai
  domain service. Trạng thái `CANCELLED` (tách khỏi `CLOSED`) được bổ sung ở PR
  schema riêng do DB OWNER duyệt.
- B4 chưa có mã input tổng quát, email trùng hoặc mọi loại tài nguyên 404.
  Domain mới cần nhóm bổ sung/chốt catalog; không dùng sai mã 005 để lấp chỗ trống.

## 11. Hợp đồng thông báo (NTF) — phạm vi MVP đã chốt (30/11/2026)

Nhóm chốt triển khai thông báo **in-app MVP** (không gửi email) để đáp ứng
US-006 và các chuyển trạng thái cốt lõi; bảng `Notification` được bổ sung ở PR
schema riêng cho DB OWNER duyệt.

| Mã | Sự kiện B3 | Người nhận theo B3 | Phạm vi MVP |
| --- | --- | --- | --- |
| NTF-001 | Tạo yêu cầu thuê | Chủ thiết bị | Ưu tiên (US-005/006) |
| NTF-002 | Duyệt yêu cầu | Người thuê | Ưu tiên (US-007) |
| NTF-003 | Từ chối yêu cầu | Người thuê | Ưu tiên (US-007) |
| NTF-004 | Hết hạn chờ duyệt 24h | Hai phía | **Bỏ (Q3 không làm EXPIRED)** |
| NTF-005 | Người thuê hủy | Chủ thiết bị | Ưu tiên (US-008) |
| NTF-006 | Chủ thiết bị hủy | Người thuê | Có (US-008) |
| NTF-007 | Xác nhận nhận đồ | Chủ thiết bị | Ưu tiên (US-010) |
| NTF-008 | Xác nhận trả đồ | Người thuê | Ưu tiên (US-011) |
| NTF-009 | Tự nhả cọc | Hai phía | Có (US-009) |
| NTF-010 | Mở khiếu nại | Phía đối diện và admin | Ưu tiên (US-012) |
| NTF-011 | Phân xử xong | Hai phía | Ưu tiên (US-012) |
| NTF-012 | Admin khóa user | User bị khóa | Có (US-013) |
| NTF-013 | Admin ẩn item | Chủ thiết bị | Có (US-013) |

Quy tắc hợp đồng MVP đã chốt:

- **Dữ liệu tối thiểu:** `Notification { id, userId, code, bookingId?, itemId?, readAt?, createdAt }`, index `(userId, readAt)` và `(userId, createdAt)`.
- **Phát trong cùng transaction:** ghi thông báo bằng repository cùng `tx` khi chuyển trạng thái nghiệp vụ (bảo đảm chỉ phát khi transaction commit, không phát lại khi đọc danh sách).
- **Hiển thị động lúc đọc:** nội dung hiển thị (tên thiết bị, giá/cọc, trạng thái booking hiện tại) được truy vấn/dựng tại thời điểm đọc để luôn phản ánh trạng thái mới nhất.
- **API dự kiến:** `GET /api/notifications` (chỉ trả thông báo của chính user đang đăng nhập) và `POST /api/notifications/:id/read` (kiểm tra quyền sở hữu `userId`).
- **NTF-004** không phát do Q3 không triển khai `EXPIRED`.

---

Nguồn gốc: hợp nhất từ `backend-flows.md` và `error-contract.md` (hai file gốc
đã được xóa khỏi repo sau hợp nhất; không giữ lại các mục bàn giao PR/regression
lịch sử — xem git history).
