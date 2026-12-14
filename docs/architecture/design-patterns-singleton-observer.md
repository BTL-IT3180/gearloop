# GearLoop — Tài liệu Design Patterns: Singleton & Observer

Tài liệu đối chiếu trực tiếp mã nguồn trên nhánh `main` cho hai mẫu thiết kế **Singleton** và **Observer** thuộc phần phụ trách của **Lê Anh Dũng**, tuân thủ nguyên tắc: không gán ghép pattern không có thật và không tự ý thay đổi kiến trúc phân tầng (`Route Handler → Service → Repository → Prisma Client`) đã chốt trong [ADR-006](./adrs/006-layered-architecture.md).

---

## 1. Singleton Pattern — Prisma Client (`src/server/db/client.ts`)

### 1.1. Vấn đề cần giải quyết
- Ở môi trường phát triển (`next dev`), cơ chế Hot Module Replacement (HMR) của Next.js App Router nạp lại module nhiều lần. Nếu mỗi lần import lại khởi tạo `new PrismaClient()`, ứng dụng sẽ mở thêm connection pool mới tới PostgreSQL 16, nhanh chóng gây cạn kết nối (`too many clients`).
- Ở môi trường runtime chuẩn (`next start`), các tầng repository và service cần dùng chung một `PrismaClient` duy nhất trong tiến trình Node.js để tái sử dụng connection pool ổn định.

### 1.2. Cách hoạt động
- Module `src/server/db/client.ts` ép kiểu `globalThis` sang `{ prisma?: PrismaClient }` (`globalForPrisma`).
- Khi khởi tạo `prisma`, hệ thống ưu tiên tái sử dụng `globalForPrisma.prisma` nếu đã tồn tại; chỉ gọi `new PrismaClient()` khi chưa có instance nào.
- Ở mọi môi trường khác `production` (`NODE_ENV !== "production"`), instance vừa tạo được lưu ngược vào `globalForPrisma.prisma` để tồn tại xuyên suốt các lần HMR. Ở `production`, module được cache theo cơ chế module singleton tự nhiên của Node.js.
- Để không khóa chặt khả năng kiểm thử và giao dịch nhiều bảng, các repository/service nhận tham số tùy chọn `db` hoặc `tx` (ví dụ `DbClient = PrismaClient | Prisma.TransactionClient`), mặc định dùng `prisma` singleton.

### 1.3. Sơ đồ hoạt động

```mermaid
flowchart TD
    A["Module import prisma từ src/server/db/client.ts"] --> B{"globalThis.prisma đã tồn tại?"}
    B -- "Có (HMR dev reload)" --> C["Tái sử dụng instance sẵn có"]
    B -- "Chưa (lần đầu khởi chạy)" --> D["Tạo new PrismaClient()"]
    D --> E{"NODE_ENV !== 'production'?"}
    E -- "Có" --> F["Gán globalThis.prisma = prisma"]
    E -- "Không" --> G["Dùng cache module Node.js"]
    C --> H["Export prisma cho Repository / Service"]
    F --> H
    G --> H
    H --> I[("PostgreSQL 16 Connection Pool")]
```

### 1.4. Dẫn chứng trong mã nguồn
- **Định nghĩa Singleton** ([`src/server/db/client.ts`](../../src/server/db/client.ts#L1-L10)):

```ts
import { PrismaClient } from "@prisma/client";

// Singleton Prisma client — tránh mở nhiều connection pool khi hot-reload ở dev.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

- **Nơi sử dụng thực tế:**
  - [`src/server/repositories/booking.repository.ts`](../../src/server/repositories/booking.repository.ts#L2) import `prisma` làm giá trị mặc định cho `db: DbClient = prisma` trong `findUserById`, `listBookingsByRenter`, `listBookingsByOwner`.
  - [`src/server/services/booking.service.ts`](../../src/server/services/booking.service.ts#L18) sử dụng `options?.db ?? prisma` trong `createBookingRequest` và gọi `db.$transaction(...)` với mức cô lập `Serializable`.
  - *Ghi chú đối chiếu trung thực:* Script CLI chạy một lần [`src/db/seed.ts`](../../src/db/seed.ts#L10) tự tạo `new PrismaClient()` riêng và gọi `prisma.$disconnect()` khi kết thúc tiến trình seed — đây là tác vụ CLI độc lập, không chạy trong web runtime.

### 1.5. Ưu điểm và nhược điểm
- **Ưu điểm:**
  - Ngăn rò rỉ connection pool PostgreSQL khi HMR ở môi trường dev.
  - Gọn nhẹ, không phụ thuộc framework DI phức tạp, tương thích trực tiếp với Next.js App Router.
  - Vẫn giữ được khả năng tiêm `db`/`tx` khi chạy transaction hoặc integration test.
- **Nhược điểm:**
  - Phạm vi Singleton chỉ nằm trong **một tiến trình Node.js**; nếu triển khai nhiều worker/serverless instance độc lập thì mỗi tiến trình vẫn có một pool riêng.
  - Nếu code gọi trực tiếp global `prisma` mà không hỗ trợ tham số `db` thì khó cô lập test DB (GearLoop đã khắc phục bằng tham số `db`/`tx` ở service và repository).

---

## 2. Observer Pattern — Khảo sát `NotificationBell` (`src/features/notifications/NotificationBell.tsx`)

### 2.1. Kết luận khảo sát trung thực
- GearLoop **không** cài đặt hệ thống class/interface GoF `Subject / Observer` tự viết, và **không** sử dụng cơ chế push real-time (WebSocket / Server-Sent Events).
- Cơ chế Observer thực tế hiện diện trong `NotificationBell.tsx` là **DOM EventTarget Observer tích hợp sẵn của trình duyệt** (`document.addEventListener` / `document.removeEventListener`) kết hợp với **trạng thái phản ứng của React** (`useState`, `useEffect`, `useCallback`) để đồng bộ giao diện.
- Ở phía backend, thông báo được ghi trực tiếp trong transaction DB thay vì phát qua một Event Bus bất đồng bộ (xem mục 2.4).

### 2.2. Vấn đề cần giải quyết
- Component chuông thông báo (`NotificationBell`) trên thanh header cần:
  1. Đóng panel dropdown tự động khi người dùng click ra ngoài vùng chuông (`mousedown`) hoặc nhấn phím `Escape` (`keydown`).
  2. Chỉ lắng nghe các sự kiện toàn cục trên `document` khi panel đang mở (`open === true`) và hủy đăng ký sạch sẽ khi đóng hoặc unmount để tránh rò rỉ bộ nhớ (`memory leak`).
  3. Đồng bộ danh sách thông báo và số lượng chưa đọc (`unreadCount`) từ API mỗi khi mount hoặc mở chuông, cũng như sau thao tác đánh dấu đã đọc.

### 2.3. Cách hoạt động
1. **DOM EventTarget Observer (`addEventListener` / `removeEventListener`):**
   - `document` đóng vai trò **Subject** phát sự kiện `"mousedown"` và `"keydown"`.
   - Hai hàm `handleOutsideClick` và `handleEscape` đóng vai trò **Observer** đăng ký vào `document` bên trong `useEffect` phụ thuộc `[open]`.
   - Khi `open` chuyển về `false` hoặc component unmount, hàm cleanup của `useEffect` gọi `document.removeEventListener(...)` để hủy đăng ký.
2. **Pull-based UI state (`fetch` + React state):**
   - Khi component mount (`useEffect` dòng 55–57) hoặc khi người dùng bấm mở chuông (`handleToggle` dòng 80–86), client gọi `GET /api/notifications?limit=8` (`cache: "no-store"`) và cập nhật `items`, `unreadCount`.
   - Khi người dùng bấm một thông báo (`handleOpenItem`) hoặc bấm "Đọc tất cả" (`handleMarkAllRead`), component gọi `POST /api/notifications/:id/read` hoặc `POST /api/notifications/read-all`, cập nhật state local rồi điều hướng tới `item.href`.
3. **Đối chiếu cơ chế phát thông báo ở Backend:**
   - Trong [`src/server/services/notification.service.ts`](../../src/server/services/notification.service.ts#L68-L79), `emitNotification(tx, input)` được gọi trực tiếp bên trong `prisma.$transaction` của các service nghiệp vụ (như [`createBookingRequest`](../../src/server/services/booking.service.ts#L263-L268) phát `NTF-001`). Cách này bảo đảm thông báo và thay đổi trạng thái booking cùng commit hoặc cùng rollback (ACID), tránh trường hợp phát sự kiện khi giao dịch DB thất bại.

### 2.4. Sơ đồ hoạt động

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant Bell as NotificationBell (Observer UI)
    participant Doc as document (DOM EventTarget Subject)
    participant API as /api/notifications
    participant Tx as Booking/Notification Service (Backend Tx)

    Note over Tx: Khi phát sinh nghiệp vụ (vd: tạo booking)
    Tx->>Tx: emitNotification(tx, NTF-001) trong cùng $transaction

    Bell->>API: GET /api/notifications?limit=8 (khi mount)
    API-->>Bell: { items, unreadCount }

    User->>Bell: Click nút chuông (handleToggle → open = true)
    Bell->>Doc: addEventListener("mousedown", handleOutsideClick)
    Bell->>Doc: addEventListener("keydown", handleEscape)
    Bell->>API: GET /api/notifications?limit=8 (làm mới danh sách)
    API-->>Bell: { items, unreadCount }

    alt Click ngoài panel hoặc nhấn Escape
        User->>Doc: mousedown (ngoài containerRef) / keydown ("Escape")
        Doc-->>Bell: Notify listener → setOpen(false)
        Bell->>Doc: removeEventListener("mousedown" & "keydown") [cleanup]
    end
```

### 2.5. Dẫn chứng trong mã nguồn
- **Đăng ký & hủy đăng ký Observer trong [`src/features/notifications/NotificationBell.tsx`](../../src/features/notifications/NotificationBell.tsx#L55-L86):**

```tsx
  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);
```

- **Đánh dấu đã đọc & đồng bộ state:** xem `handleOpenItem` và `handleMarkAllRead` tại [`src/features/notifications/NotificationBell.tsx`](../../src/features/notifications/NotificationBell.tsx#L88-L132).
- **Backend phát thông báo nguyên tử theo transaction:** xem `emitNotification` tại [`src/server/services/notification.service.ts`](../../src/server/services/notification.service.ts#L68-L79).

### 2.6. Ưu điểm và nhược điểm
- **Ưu điểm:**
  - Tận dụng cơ chế `EventTarget` chuẩn của DOM và cleanup trong `useEffect`, không tự đẻ thêm lớp `Subject/Observer` dư thừa.
  - Phía backend gọi `emitNotification(tx, ...)` cùng transaction nghiệp vụ giúp không bao giờ sinh thông báo ma khi rollback.
- **Nhược điểm:**
  - Client sử dụng mô hình kéo (`fetch` khi mount và khi mở panel) nên chưa cập nhật real-time ngay lập tức nếu người dùng đang giữ nguyên trang mà không mở lại chuông hoặc điều hướng.
  - Phía backend, service nghiệp vụ gọi trực tiếp `emitNotification` nên có phụ thuộc trực tiếp vào module notification (đánh đổi lấy tính nhất quán ACID thay cho Event Bus tách rời).
