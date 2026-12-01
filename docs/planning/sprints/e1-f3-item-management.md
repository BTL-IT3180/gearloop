# E1-F3 — Quản lý tin đã đăng (US-003)

Bản ghi triển khai ngày 30/11/2026 cho feature `E1-F3` (US-003), bao gồm 3 task: `E1-F3-T1`, `E1-F3-T2` và `E1-F3-T3`.

## 1. Mục tiêu và phạm vi

Triển khai đầy đủ tính năng quản lý tin cho thuê dành cho Chủ thiết bị (`OWNER`) theo kiến trúc phân tầng 3 lớp (ADR-006: `Route Handler → Service → Repository → Prisma Client`) và các quy tắc nghiệp vụ `BR-003-01..04`.

## 2. Chi tiết theo task

| Task | Tên task & Yêu cầu | Triển khai trong code |
|---|---|---|
| **E1-F3-T1** | Sửa tin đã đăng + bảo toàn snapshot booking đã tạo (`AC-003-02`, `AC-003-03`, `BR-003-02`) | `src/server/services/item.service.ts` (`updateItem`), `src/server/repositories/item.repository.ts` (`update`). Sửa giá niêm yết trong `RateTier` và mô tả độc lập với booking, bảo toàn snapshot `totalVnd` và `depositVnd` của các Booking cũ. |
| **E1-F3-T2** | Tạm ẩn / mở lại tin + chặn khi có booking `CONFIRMED`/`PICKED_UP` (`AC-003-04..06`, `AC-003-08`, `BR-003-04`) | `itemService.updateItem` kiểm tra `itemRepository.countActiveBookings()`. Nếu có booking `APPROVED` hoặc `PICKED_UP`, ném `AppError("ERR-USR-020")` (HTTP 409). Chặn mở lại tin nếu tin bị Admin khóa (`SUSPENDED`). |
| **E1-F3-T3** | Quản lý ảnh tin + phân quyền sở hữu + kiểm thử (`AC-003-01`, `AC-003-07`) | `updateItemSchema` ràng buộc ≥ 1 ảnh; `requireOwnership` chặn sửa tin của chủ khác với `ERR-USR-008` (HTTP 403); `getMyItems` chỉ lấy tin của chính chủ (`AC-003-01`). Bộ kiểm thử đầy đủ tại `tests/item-management.test.ts`. |

## 3. Các file tạo mới

1. **`src/lib/validation/item.ts`**: Zod validation schemas (`updateItemSchema`, `rateTierInputSchema`, `itemPhotoInputSchema`, `itemIdParamSchema`).
2. **`src/server/repositories/item.repository.ts`**: Tầng truy vấn Prisma thuần (`findById`, `findByOwnerId`, `countActiveBookings`, `update`).
3. **`src/server/services/item.service.ts`**: Tầng nghiệp vụ, RBAC (`requireRole`, `requireOwnership`), kiểm tra trạng thái booking đang chạy, bọc transaction (`prisma.$transaction`).
4. **`src/app/api/items/[id]/route.ts`**: API Route Handler `GET` và `PATCH`, bọc `withApi()`, parse JSON input an toàn.
5. **`src/app/api/items/mine/route.ts`**: API Route Handler `GET` danh sách tin của Owner hiện tại.
6. **`tests/item-management.test.ts`**: Bộ unit test tự động Vitest bao phủ toàn diện 8 Acceptance Criteria (`AC-003-01` đến `AC-003-08`).

## 4. Acceptance Criteria Checklist

- [x] **AC-003-01**: Owner xem danh sách tin của chính mình (`getMyItems`).
- [x] **AC-003-02**: Cập nhật mô tả, giá và khung ngày rảnh (`updateItem`).
- [x] **AC-003-03**: Sửa giá niêm yết không làm thay đổi snapshot tiền của booking cũ (`BR-003-02`).
- [x] **AC-003-04**: Tạm ẩn tin sang `ARCHIVED` khi không có booking đang hoạt động.
- [x] **AC-003-05**: Chặn tạm ẩn tin và trả `ERR-USR-020` khi có booking `APPROVED` hoặc `PICKED_UP`.
- [x] **AC-003-06**: Mở lại tin từ `ARCHIVED` sang `ACTIVE`.
- [x] **AC-003-07**: Thao tác trên tin của chủ khác bị chặn với `ERR-USR-008` (`ForbiddenError` / HTTP 403).
- [x] **AC-003-08**: Tin bị Admin khóa `SUSPENDED` không thể tự mở lại bởi Owner.
