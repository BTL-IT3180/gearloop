# Tổng quan Kiến trúc Phân tầng (MVC vs. Layered) & Design Patterns

Tài liệu đối chiếu mô hình MVC truyền thống với kiến trúc phân tầng thực tế của **GearLoop** (theo [ADR-006](./adrs/006-layered-architecture.md)), kiểm kê hiện trạng mã nguồn **v1**, tách bạch với định hướng **v2**, và ghi nhận bảng đối chiếu `import` trước/sau khi tách các hợp đồng dùng chung trong **E4-F6-T1 (#296)**.

---

## 1. Đối chiếu mô hình MVC với Kiến trúc phân tầng thực tế của GearLoop

### 1.1. Vấn đề của MVC truyền thống trong bài toán GearLoop

Trong kiến trúc **Model–View–Controller (MVC)** cổ điển, tầng **Model** đảm nhiệm đồng thời cả quy tắc nghiệp vụ (Business Logic) lẫn truy xuất cơ sở dữ liệu (Data Access). Với bài toán cho thuê thiết bị của GearLoop — nơi một giao dịch đặt lịch đòi hỏi khóa bản ghi theo thứ tự chống deadlock, kiểm tra xung đột ngày, khóa `CalendarDay`, ghi sổ `DepositLedger`, lưu `AuditLog` và phát `Notification` trong cùng một transaction — việc dồn toàn bộ vào Model sẽ tạo ra *Fat Model*, khó kiểm thử tích hợp và dễ phát sinh xung đột mã nguồn khi nhiều thành viên làm việc song song.

### 1.2. Kiến trúc phân tầng thực tế và các điểm vào được phép (Entry Points — ADR-006)

GearLoop được xây dựng trên **Next.js 15 App Router** và tổ chức thành **4 tầng phân tách nghiêm ngặt** từ giao diện xuống cơ sở dữ liệu, tuân thủ nguyên tắc: **phụ thuộc một chiều từ trên xuống dưới, mỗi tầng chỉ gọi tầng ngay bên dưới hoặc hợp đồng dùng chung thuần túy, không nhảy cóc và không tạo phụ thuộc vòng**.

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ [Presentation / Entry Points]                                              │
│  1) HTTP API Routes      : src/app/api/**/route.ts (+ withApi + Zod)       │
│  2) Server Components    : src/app/(app)/**/page.tsx (đọc trực tiếp Svc)   │
│  3) Server Actions       : src/features/auth/actions.ts ("use server")     │
│  4) Route Access Guard   : src/middleware.ts + server/middleware/          │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │  Actor + Validated Input
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ [Service Layer]          src/server/services/*.service.ts                  │
│                          src/server/services/booking/{rules,lock,effects}  │
│  - Nghiệp vụ, RBAC, ownership, ranh giới transaction (Serializable / RC)   │
│  - Dùng chung: server/utils/actor.ts, server/utils/transaction.ts,         │
│                features/deposits/rules.ts                                  │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │  Domain DTO + tx client
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ [Repository Layer]       src/server/repositories/*.repository.ts           │
│                          src/server/repositories/auth-session.ts           │
│  - Toàn bộ truy vấn Prisma & khóa hàng (FOR UPDATE / FOR SHARE)            │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ [ORM & Database]         src/server/db/client.ts ──► PostgreSQL 16         │
└────────────────────────────────────────────────────────────────────────────┘
```

#### Quy ước các điểm vào được phép gọi vào hệ thống

| Điểm vào (Entry Point) | Vị trí | Được phép gọi | Không được phép |
| --- | --- | --- | --- |
| **HTTP API Route Handler** | `src/app/api/**/route.ts` | Bọc `withApi()`, đọc session qua `getCurrentUser()`, gọi tầng **Service** (ngoại lệ thuần kỹ thuật: `/api/health`) | Tự viết query Prisma nghiệp vụ, chứa logic nghiệp vụ phức tạp |
| **Server Component Page** | `src/app/(app)/**/page.tsx` | Đọc session qua `getCurrentUser()` và gọi trực tiếp hàm đọc của tầng **Service** phía máy chủ (không cần tự gọi lại HTTP nội bộ) | Gọi thẳng `prisma` hoặc ghi dữ liệu nghiệp vụ khi render |
| **Server Action** | `src/features/auth/actions.ts` | Gọi Auth.js (`signIn` / `signOut`) cho luồng đăng nhập/đăng xuất | Tự tạo hệ thống session song song hoặc bỏ qua kiểm tra quyền |
| **Cron / Internal Route** | `src/app/api/cron/deposits/route.ts` | Xác thực secret header rồi gọi `deposit-history.service.ts` | Tự viết query cập nhật booking/ledger trong route |
| **Route Guard Middleware** | `src/middleware.ts` | Đọc phiên qua Auth.js `auth()` và áp bảng `src/server/middleware/route-access.ts` | Thay thế kiểm tra quyền/ownership ở tầng Service |

---

## 2. Kiểm kê hiện trạng v1 & Mọi ngoại lệ truy vấn trực tiếp Prisma

### 2.1. Số liệu thực tế ở hiện trạng v1

| Nhóm thành phần | Vị trí | Số lượng (v1) | Ghi chú |
| --- | --- | ---: | --- |
| **API Route modules** | `src/app/api/**/route.ts` | **31** | 29 route nghiệp vụ gọi Service, 1 route Auth.js (`auth/[...nextauth]`), 1 route health check (`health`) |
| **Service modules** | `src/server/services/` | **14** service chính + **3** mô-đun con booking | 14 file `*.service.ts` / `public-item-service.ts` và 3 file tách trách nhiệm trong `src/server/services/booking/` (`booking-rules.ts`, `booking-lock.ts`, `booking-effects.ts`) |
| **Repository modules** | `src/server/repositories/` | **14** | 13 file `*.repository.ts` / `public-item-repository.ts` + `auth-session.ts` |
| **Shared Server Utils & Domain Rules** | `src/server/utils/` & `src/features/deposits/rules.ts` | **6** | `actor.ts`, `transaction.ts`, `validation.ts`, `claim-validation.ts`, `claim-window.ts`, `features/deposits/rules.ts` |
| **Server Component pages** | `src/app/**/page.tsx` | **18** tổng (**15** gọi thẳng Service) | 15 trang gọi trực tiếp `src/server/services/*` không qua HTTP; 3 trang còn lại chỉ đọc session hoặc UI tĩnh (`admin/page.tsx`, `(auth)/login/page.tsx`, `forbidden/page.tsx`) |
| **Server Action modules** | `src/features/auth/actions.ts` | **1** | Chỉ dùng cho đăng nhập/đăng xuất Auth.js |

#### Danh sách 15 Server Component pages gọi trực tiếp tầng Service (không qua HTTP)

1. `src/app/(app)/page.tsx` → `public-item-service`
2. `src/app/(app)/items/page.tsx` → `public-item-service`
3. `src/app/(app)/items/[id]/page.tsx` → `public-item-service`
4. `src/app/(app)/items/new/page.tsx` → `item.service`
5. `src/app/(app)/my-items/page.tsx` → `item.service`
6. `src/app/(app)/bookings/page.tsx` → `booking.service`
7. `src/app/(app)/bookings/[id]/handover/page.tsx` → `condition-report.service`
8. `src/app/(app)/requests/page.tsx` → `booking.service`
9. `src/app/(app)/deposits/page.tsx` → `deposit-history.service`
10. `src/app/(app)/disputes/page.tsx` → `claim-review.service`
11. `src/app/(app)/disputes/[id]/page.tsx` → `claim-review.service`
12. `src/app/(app)/notifications/page.tsx` → `notification.service`
13. `src/app/(app)/admin/users/page.tsx` → `admin-user.service`
14. `src/app/(app)/admin/items/page.tsx` → `admin-item.service`
15. `src/app/(app)/admin/audit-logs/page.tsx` → `admin-audit.service`

### 2.2. Mọi ngoại lệ truy vấn trực tiếp Prisma ở v1

Ngoài 14 repository trong `src/server/repositories/`, toàn bộ mã nguồn runtime (`src/`) chỉ còn **3 ngoại lệ truy vấn trực tiếp Prisma** (không tính script CLI `src/db/seed.ts` và các file `*.test.ts`):

| # | File | Truy vấn trực tiếp | Phân loại & Lý do được chấp nhận ở v1 |
| --- | --- | --- | --- |
| 1 | `src/app/api/health/route.ts` | `prisma.$queryRaw\`SELECT 1\`` | **Ngoại lệ kỹ thuật (ADR-006):** endpoint kiểm tra tình trạng kết nối DB thuần kỹ thuật, không có nghiệp vụ. |
| 2 | `src/features/auth/credentials.ts` | `prisma.user.findUnique(...)` | **Ngoại lệ hạ tầng Auth.js:** callback `authorizeCredentials` kiểm tra email, `passwordHash` (bcrypt) và `isActive` khi đăng nhập. |
| 3 | `src/features/auth/session-token.ts` | `prisma.user.findUnique(...)` | **Ngoại lệ hạ tầng Auth.js:** callback `validateSessionToken` đối chiếu lại `isActive` và `role` trên PostgreSQL mỗi request; phần kiểm tra phiên thu hồi đã đi qua `src/server/repositories/auth-session.ts`. |

> **Xác nhận tầng Service:** 9 service (`admin-audit`, `admin-item`, `admin-user`, `booking`, `claim-review`, `condition-report`, `deposit-history`, `item`, `upload`) có import `prisma` từ `../db/client` **chỉ để làm `db` mặc định và mở ranh giới transaction** (`prisma.$transaction` / `runTransactionWithRetry`), **không có bất kỳ truy vấn `prisma.<model>` trực tiếp nào** trong toàn bộ `src/server/services/`.

---

## 3. Tách hợp đồng dùng chung & Đối chiếu `import` trước/sau (#296)

### 3.1. Các hợp đồng dùng chung phía máy chủ sau khi chuẩn hóa

1. **Hợp đồng Actor dùng chung (`src/server/utils/actor.ts` + `src/server/services/active-account.service.ts`):**
   - `src/server/utils/actor.ts` (thuần túy, không phụ thuộc repository/service) xuất `ServiceActor`, `ActorRbacSession`, `toRbacSession`, `requireActorRole`.
   - `src/server/services/active-account.service.ts` tập trung cả hai biến thể đối chiếu tài khoản trên PostgreSQL:
     - `assertActiveAccount`: kiểm tra tồn tại, `isActive`, và `record.role === actor.role` (dùng cho `claim-review`, `deposit-history`).
     - `assertActiveActor`: kiểm tra tồn tại, `isActive`, và `allowedRoles.includes(record.role)` (dùng chung cho `booking`, `condition-report`, `upload`).
   - Xóa bỏ lặp lại `toRbacSession` ở 6 service và xóa bỏ việc các service khác phải import `ServiceActor` từ `item.service.ts` hay `BookingActor` từ `booking.service.ts`.

2. **Nguồn sự thật duy nhất cho quy tắc đặt cọc (`src/features/deposits/rules.ts`):**
   - Gom đầy đủ các hàm tính toán thuần túy về tiền cọc:
     - `calculateDeductionVnd(depositVnd, percent)` — làm tròn nửa đồng chính xác bằng `BigInt`.
     - `summarizeDeposit(entries)` — tổng hợp `{ heldVnd, balanceVnd }` (giữ nguyên contract cũ cho toàn bộ test/service).
     - `summarizeRefundedDeposit(entries)` — tổng hợp tiền cọc đã hoàn (`RELEASE` + `VOID`) cho view booking.
     - `resolveDepositCapPercent(rawValue, fallback)` — chuẩn hóa trần `%` cọc từ `PolicySetting` (thay thế logic lặp lại ở `booking.service.ts` và `item.service.ts`).
     - `checkFullDepositHeld(entries, expectedDepositVnd)` — kiểm tra tính nhất quán sổ cái trước khi hoàn cọc toàn phần (dùng chung ở `booking.service.ts` reject/cancel và `deposit-history.service.ts` auto-release).

3. **Quy ước xử lý tương tranh & transaction dùng chung (`src/server/utils/transaction.ts`):**
   - Bổ sung vào mô-đun transaction dùng chung:
     - `isUniqueOrConcurrencyConflict(error)` — nhận diện xung đột tương tranh (`P2034`, `P2028`, `40001`, `40P01`) và trùng khóa duy nhất (`P2002`) cho luồng bàn giao.
     - `runSerializableTransaction(db, work, options)` — quy ước chạy `Serializable` kèm retry có giới hạn.
     - `runBookingDecisionTransaction(db, work, options)` — đóng gói quy ước `decisionSnapshotRead` cho các thao tác quyết định trạng thái booking (`approve` / `cancel`, AC-007-06).

4. **Tách luồng đặt chỗ (`booking`) theo trách nhiệm:**
   - `src/server/services/booking/booking-rules.ts`: hằng số trạng thái, định dạng `BookingView`, tính chiết khấu voucher, chính sách hủy trước nhận đồ (48h / hoàn tiền thuê / cảnh báo Q5) và sinh mã voucher.
   - `src/server/services/booking/booking-lock.ts`: khóa theo thứ tự chuẩn (`Rank 1 User ASC -> Rank 2 Item`) cho tạo booking và cho quyết định booking.
   - `src/server/services/booking/booking-effects.ts`: side-effect ghi `AuditLog` và phát thông báo (`NTF-001`, `NTF-002`, `NTF-003`, `NTF-005`, `NTF-006`) trong cùng `tx`.
   - `src/server/services/booking.service.ts`: facade điều phối mỏng, giữ nguyên 100% public exports (`BookingActor`, `BookingView`, `CancelBookingResult`, `createBookingRequest`, `listRenterBookings`, `listOwnerBookings`, `approveBookingRequest`, `rejectBookingRequest`, `cancelBookingBeforePickup`).

### 3.2. Bảng đối chiếu `import` TRƯỚC và SAU khi tách (#296)

| File | `import` / định nghĩa TRƯỚC khi tách | `import` SAU khi tách | Vấn đề đã giải quyết |
| --- | --- | --- | --- |
| `src/server/services/active-account.service.ts` | `import type { ServiceActor } from "./item.service"` + tự tạo object session | `import { requireActorRole, type ServiceActor } from "../utils/actor"` | Xóa phụ thuộc chéo từ service nền sang `item.service` |
| `src/server/services/item.service.ts` | Tự khai báo `ServiceActor`, `toRbacSession`, `depositCap` + `import { DEPOSIT_MAX_PERCENT } from "../../lib/validation/item"` | `import { toRbacSession, type ServiceActor } from "../utils/actor"`, `import { resolveDepositCapPercent } from "../../features/deposits/rules"` | Không lặp `toRbacSession` và quy tắc trần cọc |
| `src/server/services/booking.service.ts` | Tự khai báo `BookingActor`, `toRbacSession`, `assertActiveActor`, `resolveDepositCap`, `formatBookingView`, lock/effect; re-export `isConcurrencyConflict` | `import { toRbacSession, type ServiceActor } from "../utils/actor"`, `import { checkFullDepositHeld, resolveDepositCapPercent } from "../../features/deposits/rules"`, `import { runBookingDecisionTransaction, runSerializableTransaction } from "../utils/transaction"`, `import { assertActiveActor } from "./active-account.service"`, `./booking/{booking-rules,booking-lock,booking-effects}` | Tách 4 trách nhiệm rõ ràng, bỏ proxy `isConcurrencyConflict`, dùng chung actor/deposit/transaction |
| `src/server/services/condition-report.service.ts` | `import { isConcurrencyConflict, type BookingActor } from "./booking.service"` + tự khai báo `toRbacSession`, `isHandoverConflict`, `assertActiveHandoverActor` | `import { toRbacSession, type ServiceActor } from "../utils/actor"`, `import { isUniqueOrConcurrencyConflict, runSerializableTransaction } from "../utils/transaction"`, `import { assertActiveActor } from "./active-account.service"` | Xóa hoàn toàn phụ thuộc chéo vào `booking.service` |
| `src/server/services/claim-review.service.ts` | `import type { ServiceActor } from "./item.service"` + inline `{ user: ... }` | `import { toRbacSession, type ServiceActor } from "../utils/actor"` | Xóa phụ thuộc chéo vào `item.service`, giữ nguyên logic #285/#286 |
| `src/server/services/deposit-history.service.ts` | `import type { ServiceActor } from "./item.service"`, tự kiểm tra `heldVnd !== booking.depositVnd \|\| balanceVnd !== heldVnd` | `import type { ServiceActor } from "../utils/actor"`, `import { checkFullDepositHeld, summarizeDeposit } from "../../features/deposits/rules"` | Xóa phụ thuộc chéo vào `item.service`, tái sử dụng quy tắc cọc |
| `src/server/services/upload.service.ts` | `import type { ServiceActor } from "./item.service"`, `import { bookingRepository }`, tự khai báo `toRbacSession` và logic DB trong `assertActiveUploadActor` | `import { toRbacSession, type ServiceActor } from "../utils/actor"`, `import { assertActiveActor } from "./active-account.service"` | Xóa phụ thuộc chéo vào `item.service` và logic kiểm tra user lặp |
| `src/server/services/admin-user.service.ts` | Tự khai báo `AdminActor` và `toRbacSession` | `import { toRbacSession, type ServiceActor } from "../utils/actor"` (`export type AdminActor = ServiceActor`) | Thống nhất kiểu actor và helper RBAC |
| `src/server/services/notification.service.ts` | Tự khai báo `NotificationActor` và `toRbacSession` | `import { toRbacSession, type ServiceActor } from "../utils/actor"` (`export type NotificationActor = ServiceActor`) | Thống nhất kiểu actor và helper RBAC |
| `tests/bookings-integration.test.ts` | `import { createBookingRequest, isConcurrencyConflict, listRenterBookings } from "../src/server/services/booking.service"` | `isConcurrencyConflict` import trực tiếp từ `../src/server/utils/transaction` | Test nhập đúng nguồn sự thật cho tiện ích tương tranh |

### 3.3. Xác nhận không có phụ thuộc vòng (Circular Dependency) và không lặp quy tắc

Đồ thị phụ thuộc sau khi tách là **DAG (Directed Acyclic Graph)** thuần một chiều:

```text
src/app/api/**/route.ts & src/app/(app)/**/page.tsx
        │
        ▼
src/server/services/*.service.ts (orchestration)
   ├──► src/server/services/booking/{booking-rules,booking-lock,booking-effects}.ts
   ├──► src/server/services/{active-account,deposit-ledger,notification,moderation-policy}.service.ts
   ├──► src/server/utils/{actor,transaction,validation,claim-validation,claim-window}.ts
   ├──► src/features/deposits/rules.ts  (pure domain rules)
   └──► src/server/repositories/*.repository.ts ──► src/server/db/client.ts
```

- `src/server/utils/actor.ts` chỉ phụ thuộc `@prisma/client` (type) và `src/lib/rbac.ts` — không phụ thuộc ngược vào `services/` hay `repositories/`.
- `src/server/utils/transaction.ts` chỉ phụ thuộc `@prisma/client` và `src/server/errors.ts` — không phụ thuộc ngược vào `services/` hay `repositories/`.
- `src/features/deposits/rules.ts` chỉ phụ thuộc `@prisma/client` (type) và `DEPOSIT_MAX_PERCENT` từ `src/lib/validation/item.ts` — hoàn toàn thuần túy.
- Không còn cạnh phụ thuộc nào từ `active-account`, `claim-review`, `deposit-history`, `upload` sang `item.service.ts`, cũng không còn cạnh nào từ `condition-report` sang `booking.service.ts`.

---

## 4. Phân biệt Hiện trạng v1 và Thiết kế v2

| Khía cạnh | Hiện trạng **v1** (đã triển khai & kiểm chứng) | Thiết kế **v2** (định hướng mở rộng, chưa triển khai trong v1) |
| --- | --- | --- |
| **Truy vấn Prisma ở Auth** | `credentials.ts` và `session-token.ts` gọi `prisma.user.findUnique` trực tiếp; thu hồi phiên qua `auth-session.ts` | Gom toàn bộ truy vấn user cho Auth.js vào `src/server/repositories/auth-user.repository.ts` để loại bỏ ngoại lệ Prisma ngoài repository |
| **Đường đọc từ Server Components** | 15 Server Component pages gọi trực tiếp tầng Service phía máy chủ | Tách rõ Read Query Service / caching có kiểm soát (tag revalidation) cho danh mục & tìm kiếm công khai |
| **Quy tắc & dòng tiền đặt cọc** | Mô phỏng nội bộ bằng sổ cái append-only `DepositLedger` + nguồn quy tắc thuần `src/features/deposits/rules.ts` | Tích hợp cổng thanh toán thực, giữ nguyên `DepositLedger` làm sổ cái kế toán bất biến + webhook idempotency |
| **Thông báo & AuditLog** | Ghi đồng bộ trong cùng transaction DB (`emitNotification`, `createAuditLog`) | Giữ AuditLog đồng bộ trong `tx`, tách gửi email/push sang Outbox Pattern & worker bất đồng bộ |
| **Tương tranh & khóa hàng** | PostgreSQL `Serializable` / `ReadCommitted` + khóa thứ bậc `row-lock.repository.ts` + `runTransactionWithRetry` / `runBookingDecisionTransaction` | Giữ nguyên invariant DB và thứ tự khóa, bổ sung telemetry/metrics cho tỉ lệ retry và thời gian giữ lock |

---

## 5. Các Design Patterns đang áp dụng trong GearLoop

1. **Layered Architecture (ADR-006):** Tách rạch ròi Entry Point → Service → Repository → ORM/DB, giảm xung đột merge giữa 4 pod.
2. **Repository Pattern (`src/server/repositories/`):** Tập trung toàn bộ query Prisma và khóa hàng (`FOR UPDATE` / `FOR SHARE`), nhận `tx` tùy chọn để tái sử dụng trong hoặc ngoài transaction.
3. **Facade & Single-Responsibility Decomposition (`booking.service.ts` + `booking/`):** Giữ API bề mặt ổn định cho route/page/test trong khi tách rõ quy tắc tính toán (`booking-rules.ts`), phạm vi khóa (`booking-lock.ts`) và side-effect (`booking-effects.ts`).
4. **Singleton (`src/server/db/client.ts`):** Dùng một thể hiện `PrismaClient` duy nhất toàn ứng dụng (gắn `globalThis` ở môi trường dev).
5. **Higher-Order Wrapper / Template Method (`withApi.ts`, `runTransactionWithRetry`, `runBookingDecisionTransaction`):** Chuẩn hóa envelope `{ data }` / `{ error, code }`, bắt `AppError`, và đóng gói cơ chế retry tương tranh.
6. **Append-Only Ledger & Audit Log (`DepositLedger`, `AuditLog`):** Mọi biến động cọc và thao tác quản trị/nghiệp vụ chỉ ghi thêm, không sửa/xóa lịch sử.
