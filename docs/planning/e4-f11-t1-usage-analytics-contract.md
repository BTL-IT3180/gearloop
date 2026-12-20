# GearLoop #317 (`E4-F11-T1`) · Hợp đồng Đặc tả Thống kê Mức độ Sử dụng Đồ của Chủ sở hữu (`US-017`)

- **Issue:** [#317](https://github.com/BTL-IT3180/gearloop/issues/317) (`E4-F11-T1`, Parent: [#267](https://github.com/BTL-IT3180/gearloop/issues/267) `E4-F11`)
- **Trạng thái:** **ĐÃ CHỐT & ĐÃ TRIỂN KHAI.** Contract `#317` đã hợp nhất tại PR `#374`, API `#318` tại PR `#381`, và UI/E2E `#319` tại PR `#382`.
- **Điều kiện tiên quyết:** Toàn bộ issue P0 trong Sprint 4 (`E4-F2`, `E4-F3`, `#287`) đã đóng trên `main`; các luồng bị ảnh hưởng (`US-003`, `US-005`, `US-008`) đã vượt qua CI.
- **Phụ trách & phối hợp:** P2 (`@Smo1brainer` phụ trách, `@bv09` tư vấn); `@Duc140610` hỗ trợ soạn thảo; `@QuocAnh-Nguyen` điều phối phân quyền; `@dungbim49` kiểm thử độc lập từng AC trên bản thiết kế.

---

## 1. Phạm vi & Công thức tính

Chủ thiết bị (`OWNER`) cần biết từng món đồ của mình được thuê bao nhiêu phần trăm số ngày đã mở cho thuê trong một khoảng thời gian gần đây, để điều chỉnh giá hoặc lịch bảo trì mà **không lộ bất kỳ thông tin cá nhân nào của người thuê**.

- **Nguồn dữ liệu duy nhất:** Bảng `CalendarDay` hiện có (`itemId`, `date`, `kind`), lọc theo các tin `Item` thuộc sở hữu của `actor.id`.
- **Công thức chuẩn (BR-017-01):**
  - `bookedDays` = số dòng `CalendarDay` có `kind = 'BOOKED'` trong `[from, to]`.
  - `freeDays` = số dòng `CalendarDay` có `kind = 'FREE'` trong `[from, to]`.
  - `blockedDays` = số dòng `CalendarDay` có `kind = 'BLOCKED'` trong `[from, to]` (**không** tính vào tử số hay mẫu số).
  - Các ngày không có dòng `CalendarDay` (chưa mở lịch) bị **bỏ qua**, không tính vào mẫu số.
  - `denominator = bookedDays + freeDays`.
  - Nếu `denominator > 0`: `utilizationPercent = Math.round((bookedDays / denominator) * 1000) / 10` (hoặc tỷ lệ chính xác `bookedDays / denominator`, hiển thị phần trăm rõ ràng).
  - Nếu `denominator === 0`: `utilizationPercent = null` → giao diện hiển thị **`N/A`**.
- **Ví dụ kiểm chứng:**
  - Trong 5 ngày: `2 BOOKED`, `2 FREE`, `1 BLOCKED` → `2 / (2 + 2) = 50%`.
  - Trong 5 ngày: `0 BOOKED`, `0 FREE`, `3 BLOCKED`, `2 ngày chưa mở` → mẫu số `0` → **`N/A`**.
  - Trong 5 ngày: `3 BOOKED`, `0 FREE`, `0 BLOCKED` → `3 / (3 + 0) = 100%`.

---

## 2. Hợp đồng API (Đề xuất)

### `GET /api/owner/analytics/utilization`

- **Quyền truy cập (RBAC — BR-017-02):**
  - Chỉ `OWNER` đã đăng nhập và còn hoạt động (`User.isActive = true` đối chiếu lại trong PostgreSQL).
  - Chưa đăng nhập → `401`.
  - Vai trò khác `OWNER` (`RENTER`, `ADMIN`) → `403 ERR-USR-008`.
  - Tài khoản bị khóa → `403 ERR-USR-011`.

- **Tham số truy vấn (Query Params):**

| Tham số | Kiểu | Bắt buộc | Quy tắc | Lỗi khi vi phạm |
| --- | --- | --- | --- | --- |
| `from` | `YYYY-MM-DD` | Không (mặc định: 30 ngày gần nhất) | Không sớm hơn `today - 90 ngày` (tối đa 90 ngày trong quá khứ) | `400 ERR-USR-005` ("Khoảng ngày thống kê tối đa 90 ngày trong quá khứ") |
| `to` | `YYYY-MM-DD` | Không (mặc định: hôm nay) | `from <= to`, và `to <= today` (hoặc không vượt quá cửa sổ 90 ngày) | `from > to` → `400 ERR-USR-003`; vượt 90 ngày → `400 ERR-USR-005` |
| `itemId` | Số nguyên dương | Không | Phải là tin thuộc `ownerId === actor.id` | Tin không tồn tại hoặc thuộc chủ khác → `404 ERR-USR-004` (không lộ tin của người khác) |
| `page` | Số nguyên dương | Không (mặc định `1`) | `>= 1` | `400 ERR-USR-005` |
| `limit` | Số nguyên dương | Không (mặc định `20`) | `1 <= limit <= 50` (tối đa 50 món/trang) | `400 ERR-USR-005` |

- **Phản hồi thành công (`200 OK`):**
```json
{
  "data": {
    "range": { "from": "2026-11-19", "to": "2026-12-19" },
    "pagination": { "page": 1, "limit": 20, "totalItems": 4, "totalPages": 1 },
    "items": [
      {
        "itemId": 12,
        "title": "Máy ảnh Sony A7 III + lens 28-70mm",
        "status": "ACTIVE",
        "bookedDays": 2,
        "freeDays": 2,
        "blockedDays": 1,
        "utilizationPercent": 50
      },
      {
        "itemId": 15,
        "title": "Bếp du lịch + bình gas mini",
        "status": "ACTIVE",
        "bookedDays": 0,
        "freeDays": 0,
        "blockedDays": 3,
        "utilizationPercent": null
      }
    ]
  }
}
```
- **Cam kết bảo mật dữ liệu (BR-017-05):** Phản hồi **không bao giờ** chứa `renterId`, `renterName`, `email`, `bookingId`, `depositVnd` hay bất kỳ định danh người thuê nào.

---

## 3. Bản phác thảo giao diện (Wireframe mức khái niệm)

Trang đề xuất: mục con hoặc tab **"Thống kê sử dụng"** gắn từ `/my-items` (hoặc route `/my-items/utilization`).

```text
+-------------------------------------------------------------------------+
| Thống kê mức độ sử dụng thiết bị                         [Quay lại tin] |
| Từ ngày: [ 2026-11-19 ]  Đến ngày: [ 2026-12-19 ]  [ Áp dụng ]          |
| (Tối đa 90 ngày trong quá khứ · Bỏ qua ngày bảo trì & ngày chưa mở)     |
+-------------------------------------------------------------------------+
| Thiết bị                    | Trạng thái | Đã đặt | Trống | Bảo trì | % |
|-----------------------------|------------|--------|-------|---------|---|
| Máy ảnh Sony A7 III         | Đang mở    |   2    |   2   |    1    |50%|
| Bếp du lịch + bình gas mini | Đang mở    |   0    |   0   |    3    |N/A|
+-------------------------------------------------------------------------+
| Trang 1 / 1 (tối đa 50 món/trang)                      [< Trước] [Sau >]|
+-------------------------------------------------------------------------+
```

---

## 4. Thiết kế dữ liệu & Kế hoạch chuyển đổi (Migration)

- **Kết luận migration:** **Không cần thay đổi schema hay tạo migration mới.**
- Dữ liệu đọc trực tiếp từ `Item` (đã có `@@index([ownerId])`) và `CalendarDay` (đã có `@@unique([itemId, date])` và `@@index([itemId, date])`).
- Truy vấn tổng hợp sử dụng `GROUP BY "itemId", "kind"` trên PostgreSQL cho tập `itemId` của trang hiện tại (tối đa 50 món), bảo đảm độ phức tạp thấp và không đọc toàn bộ lịch sử.

---

## 5. Danh sách tiêu chí nghiệm thu (`AC-017-01` → `AC-017-06`) & Kế hoạch kiểm thử (`#318`/`#319`)

| Mã AC | Kịch bản kiểm thử | Kết quả mong đợi |
| --- | --- | --- |
| `AC-017-01` | Owner xem thống kê hợp lệ (2 `BOOKED`, 2 `FREE`, 1 `BLOCKED`) | Trả `bookedDays: 2, freeDays: 2, blockedDays: 1, utilizationPercent: 50` |
| `AC-017-02` | Món đồ chỉ có `BLOCKED` hoặc chưa mở lịch (`denominator = 0`) | Trả `utilizationPercent: null`, UI hiển thị `N/A` |
| `AC-017-03` | Phân trang (tối đa 50 món/trang) và sắp xếp ổn định | `limit > 50` trả `400 ERR-USR-005`; phân trang không trùng/sót món |
| `AC-017-04` | Lọc ngày lỗi: `from > to` hoặc khoảng vượt 90 ngày trong quá khứ | `from > to` → `400 ERR-USR-003`; vượt 90 ngày → `400 ERR-USR-005` |
| `AC-017-05` | Phân quyền & bảo vệ dữ liệu chủ khác (`RENTER`, `ADMIN`, hoặc `itemId` của Owner khác) | Sai role → `403 ERR-USR-008`; `itemId` của chủ khác → `404 ERR-USR-004` |
| `AC-017-06` | Bảo mật thông tin người thuê | JSON và giao diện không chứa bất kỳ trường nào của Renter hoặc Booking |

---

## 6. Bảng phê duyệt Contract (`#317`)

| Vai trò | Người | Phạm vi | Trạng thái |
| --- | --- | --- | --- |
| Phụ trách chính (P2) | Hoàng (`@Smo1brainer`) / Bảo (`@bv09`) | Phạm vi, AC/BR, bảng UI | Đã hợp nhất PR `#374`, `#381`, `#382` |
| Điều phối phân quyền (P3) | Quốc Anh (`@QuocAnh-Nguyen`) | RBAC, mã lỗi `ERR-USR-003/004/005/008` | ☑ Đã duyệt triển khai (`@DucHieu111` — PR `#381`, `#382`) |
| DB Owner & Kiểm thử độc lập (P1) | Dũng (`@dungbim49`) | Xác nhận không cần migration; chạy walkthrough các case hợp lệ & bị từ chối | ☑ Đã duyệt DB Owner (`@dungbim49` — PR `#374`) |
