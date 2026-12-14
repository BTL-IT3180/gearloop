# Tổng quan Kiến trúc Phân tầng (MVC vs. Layered) & Design Patterns

Tài liệu đối chiếu mô hình MVC truyền thống với kiến trúc phân tầng thực tế của **GearLoop** (theo [ADR-006](./adrs/006-layered-architecture.md)), đồng thời tổng hợp bức tranh các mẫu thiết kế (Design Patterns) được áp dụng trong mã nguồn.

## 1. Đối chiếu mô hình MVC với Kiến trúc phân tầng thực tế của GearLoop

### 1.1. Vấn đề của MVC truyền thống trong bài toán GearLoop
Trong kiến trúc **Model–View–Controller (MVC)** cổ điển, tầng **Model** đảm nhiệm đồng thời cả quy tắc nghiệp vụ (Business Logic) lẫn truy xuất cơ sở dữ liệu (Data Access). Với bài toán cho thuê thiết bị của GearLoop — nơi một giao dịch đặt lịch đòi hỏi kiểm tra xung đột ngày, khóa `CalendarDay`, ghi sổ `DepositLedger` và lưu `AuditLog` trong cùng một transaction — việc dồn toàn bộ vào Model sẽ tạo ra *Fat Model*, khó kiểm thử tích hợp và dễ phát sinh xung đột mã nguồn khi nhiều thành viên làm việc song song.

### 1.2. Kiến trúc phân tầng thực tế (ADR-006)
GearLoop được xây dựng trên **Next.js 15 App Router** và tổ chức thành **4 tầng phân tách nghiêm ngặt** từ giao diện xuống cơ sở dữ liệu, tuân thủ nguyên tắc: **mỗi tầng chỉ gọi tầng ngay bên dưới nó, không nhảy cóc**.

```text
[Presentation / View]   src/app/(app)/**, src/components/**, src/features/**
         │  HTTP (JSON) / Server Actions
         ▼
[Controller / HTTP]     src/app/api/**/route.ts + withApi.ts + requireRole.ts + Zod
         │  Validated DTO
         ▼
[Service Layer]         src/server/services/*.service.ts (prisma.$transaction)
         │  Domain Logic + tx client
         ▼
[Repository & ORM]      src/server/repositories/*.repository.ts ──► src/server/db/client.ts ──► PostgreSQL 16
```
