# E4-F10-T1 (#314) — Đặc tả ví voucher và quyền chọn dùng phiếu (US-016)

> [!NOTE]
> **Trạng thái: ĐÃ CHỐT & ĐÃ TRIỂN KHAI API.** Contract `#314` đã được duyệt tại PR `#360`, phần API `#315` đã merge tại PR `#377`, và phần UI/E2E `#316` đang ở PR `#379`.

## 1. Phạm vi và lý do

US-016 là đề xuất mới (ưu tiên P1), không phải bản sửa lỗi. Hiện nay máy chủ **tự
áp dụng** voucher cũ nhất khi Renter gửi yêu cầu thuê (ADR-010, §6 của
[e4-f2-t1-policy-decisions.md](./e4-f2-t1-policy-decisions.md)). Renter không biết
mình có phiếu nào và không thể để dành phiếu cho lượt thuê đắt hơn. US-016 thêm:

1. **Ví voucher**: Renter xem danh sách phiếu của mình và trạng thái từng phiếu.
2. **Quyền chọn**: khi đặt thuê, Renter chọn **một** phiếu hoặc **không dùng** phiếu nào.

Ngoài phạm vi: cấp phiếu theo lý do mới, đổi mức giảm, chuyển nhượng, đổi phiếu ra
tiền mặt (Q6), hạn dùng (§3), thanh toán thật (không có PSP).

## 2. Hiện trạng code (đối chiếu `main` @ `3dafe79`)

| Phần | Vị trí | Hành vi hiện tại |
| --- | --- | --- |
| Bảng phiếu | `prisma/schema.prisma` · `RentalVoucher` | `recipientId`, `sourceBookingId` UNIQUE, `discountPercent` (10), `redeemedBookingId` UNIQUE nullable, `redeemedAt` |
| Snapshot trên đơn | `Booking.voucherDiscountVnd`, `Booking.appliedVoucherId` | Lưu số tiền giảm tại lúc đặt |
| Cấp phiếu | `booking.service.ts` (Owner hủy `APPROVED`) | Mã `GL-<uuid>`, 10% |
| Dùng phiếu | `createBookingRequest` → `findNextAvailableVoucher` | Tự lấy phiếu chưa dùng cũ nhất; giảm `floor(total × 10 / 100)`; giảm 0 đ thì không tiêu thụ |
| Hoàn phiếu | `releaseVoucherForBooking` khi từ chối / hủy trước `PICKED_UP` | Đặt lại `redeemedBookingId = null` |
| Khóa đồng thời | `lockBookingParticipantsAndItem` | Khóa dòng `User` của Renter trước khi đọc phiếu |

## 3. Quyết định đề xuất

| Điều khoản | ADR-010 hiện tại | US-016 đề xuất |
| --- | --- | --- |
| Cách áp dụng | Tự động, phiếu cũ nhất | **Renter chọn** 0 hoặc 1 phiếu; mặc định **"Không dùng phiếu"** |
| Số phiếu mỗi đơn | Tối đa 1, không cộng dồn | Giữ nguyên |
| Mức giảm, làm tròn | 10% tiền thuê, làm tròn xuống VND nguyên, không giảm cọc | Giữ nguyên |
| Giảm 0 đ | Không tiêu thụ phiếu | Giữ nguyên: tạo đơn với giảm 0 đ, phiếu vẫn `AVAILABLE` |
| Hạn dùng | Không hết hạn | Giữ nguyên **không hết hạn** (ADR-010 chưa thông qua hạn dùng nên không kiểm thử hạn) |
| Hoàn phiếu | Bị từ chối hoặc hủy trước `PICKED_UP` | Giữ nguyên; hoàn **đúng một lần**, kể cả khi gửi lại yêu cầu hủy |
| Chuyển nhượng | Không | Giữ nguyên; chỉ `recipientId` được xem và dùng |
| Tiền mặt | Không phạt tiền, không quy đổi (Q6) | Giữ nguyên |

## 4. Trạng thái phiếu (suy ra từ dữ liệu, không thêm cột)

| Trạng thái | Điều kiện | Ý nghĩa với Renter |
| --- | --- | --- |
| `AVAILABLE` | `redeemedBookingId IS NULL` | Dùng được cho lượt đặt mới |
| `IN_USE` | Đơn dùng phiếu đang `DEPOSIT_HELD` hoặc `APPROVED` | Đã gắn vào đơn; sẽ hoàn nếu đơn bị từ chối hoặc hủy |
| `USED` | Đơn dùng phiếu đã `PICKED_UP` trở về sau | Đã dùng hẳn, không hoàn |

Không có trạng thái `EXPIRED`. Không có trạng thái nào cho phép Owner hay Admin sửa phiếu.

## 5. Hợp đồng API

### 5.1 `GET /api/vouchers` — ví của tôi (mới)

- **Quyền:** `RENTER`, đối chiếu tài khoản còn hoạt động trong PostgreSQL
  (`assertActiveAccount`). Vai khác → `ERR-USR-008`; chưa đăng nhập → `ERR-SYS-003`.
- **Phạm vi đọc:** chỉ `recipientId = người đang đăng nhập`.
- **Sắp xếp:** `AVAILABLE` trước, trong nhóm theo `createdAt, id` tăng dần.
- **Phản hồi `200`:**

```json
{
  "data": [
    {
      "id": 12,
      "code": "GL-3F9A…",
      "discountPercent": 10,
      "status": "AVAILABLE",
      "createdAt": "2026-12-18T03:00:00.000Z",
      "source": { "bookingId": 107, "itemTitle": "Sony FX3" },
      "redeemed": null
    }
  ]
}
```

`redeemed` = `{ "bookingId", "itemTitle", "discountVnd", "redeemedAt" }` khi
trạng thái là `IN_USE` hoặc `USED`.

### 5.2 `POST /api/bookings` — thêm trường `voucherId`

```text
POST /api/bookings { itemId, startDate, endDate, voucherId?: number | null }
```

- Không gửi hoặc `null` → **không dùng phiếu** (thay cho tự áp dụng).
- Có `voucherId` → trong **cùng transaction** tạo đơn (sau khi khóa dòng `User` của
  Renter): kiểm tra phiếu thuộc Renter và đang `AVAILABLE`, tính
  `discount = floor(totalVnd × discountPercent / 100)`, lưu `voucherDiscountVnd` và
  `appliedVoucherId`, đặt `redeemedBookingId` có điều kiện `redeemedBookingId IS NULL`
  (số dòng phải bằng 1), chiếm lịch, ghi `DEPOSIT_HELD`, `AuditLog` và `NTF-001`.
  Một bước lỗi thì rollback toàn bộ.
- `AuditLog("booking.create").detail` thêm `appliedVoucherId`, cạnh
  `totalVndBeforeVoucher` và `voucherDiscountVnd` đã có.
- `voucherId` không phải số nguyên dương, hoặc gửi mảng → `ERR-USR-005`.

### 5.3 Mã lỗi mới `ERR-USR-025`

| Mã | HTTP | Khi nào | Thông điệp |
| --- | :-: | --- | --- |
| `ERR-USR-025` | 409 | Phiếu không tồn tại, không thuộc Renter, hoặc không còn `AVAILABLE` (kể cả thua khi hai yêu cầu dùng cùng phiếu) | Phiếu giảm giá không còn dùng được cho lượt thuê này. |

Ba trường hợp dùng chung một mã để không lộ việc một mã phiếu của người khác có tồn tại.

## 6. Quyền truy cập

| Hành động | Owner | Renter | Admin |
| --- | :-: | :-: | :-: |
| Xem ví voucher | — | Chỉ phiếu của mình | — |
| Chọn phiếu khi đặt thuê | — | Chỉ phiếu `AVAILABLE` của mình | — |
| Cấp phiếu | Gián tiếp khi hủy đơn `APPROVED` (E-R5) | — | Khi hủy khẩn cấp với `faultParty = OWNER` (chính sách #277, chưa triển khai — #295) |
| Sửa, xóa phiếu | — | — | — |

## 7. Thiết kế dữ liệu và chuyển đổi

- **Không đổi schema, không có migration.** Bảng và cột ở §2 đủ cho US-016; chỉ mục
  `@@index([recipientId, redeemedBookingId, createdAt])` phục vụ truy vấn ví.
- **Dữ liệu cũ:** các đơn đã tự áp dụng phiếu giữ nguyên snapshot; không backfill.
- **Seed demo (#316):** Không chèn `Booking`/`RentalVoucher` mẫu vào `src/db/seed.ts` vì bộ test `tests/seed.test.ts` và `tests/pickup-points.test.ts` yêu cầu `booking.count() === 0` sau khi chạy seed sạch (`seed.ts` bỏ qua nếu đã có `Booking`); dữ liệu voucher E2E được tạo tách riêng trong `e2e/voucher-wallet.spec.ts`.
- DB OWNER vẫn ký xác nhận "không đổi schema" và phần tài chính ở §3.

## 8. Phác thảo màn hình

```text
/vouchers — Ví voucher (menu Renter)
┌──────────────────────────────────────────────────────────┐
│ Ví voucher                                               │
│ GL-3F9A…  Giảm 10% tiền thuê   [Dùng được]               │
│   Nhận từ: lượt thuê #107 · Sony FX3 bị chủ đồ hủy       │
│ GL-77C1…  Giảm 10% tiền thuê   [Đang gắn với #121]       │
│ Chưa có phiếu nào → "Bạn chưa có voucher."               │
└──────────────────────────────────────────────────────────┘

Form đặt thuê — khối "Voucher" (chỉ hiện khi có phiếu AVAILABLE)
( • ) Không dùng phiếu
(   ) GL-3F9A… — giảm 10% ≈ -123.456 đ (ước tính)
Tiền thuê 1.234.569 đ · Giảm -123.456 đ · Cọc không đổi
"Số tiền chính thức do máy chủ tính khi gửi yêu cầu."
Lỗi ERR-USR-025 → giữ dữ liệu đã nhập, tải lại ví, chọn lại.
```

## 9. Kiểm thử bắt buộc cho #315 và #316

| AC | Kiểm thử | Tầng |
| --- | --- | --- |
| AC-016-01 | Ví chỉ trả phiếu của mình, đúng trạng thái | Vitest + PostgreSQL |
| AC-016-02, 03 | Đặt có và không có `voucherId`; kiểm tra số tiền, phiếu, sổ cọc | Vitest + PostgreSQL |
| AC-016-04 | Phiếu người khác, phiếu đã dùng, id không tồn tại → `ERR-USR-025`, không ghi dòng nào | Vitest + PostgreSQL |
| AC-016-05 | Hai yêu cầu đồng thời, hai món khác nhau, cùng phiếu → đúng một thành công | Vitest + PostgreSQL (đồng thời thật) |
| AC-016-06, 07 | Từ chối, hủy, hủy lặp lại → phiếu hoàn đúng một lần; sau `PICKED_UP` thành `USED` | Vitest + PostgreSQL |
| AC-016-08 | Owner, Admin, khách gọi ví | Vitest |
| Hành trình | Renter xem ví → chọn phiếu → đặt → Owner từ chối → phiếu dùng lại được | Playwright trên bản release |

## 10. Phê duyệt cần có trước khi lập trình

| Phần duyệt | Người duyệt | Trạng thái |
| --- | --- | --- |
| Phạm vi ví và quyền chọn phiếu (§1, §3) | Cả nhóm (4 cặp) | Đã hợp nhất PR `#360` |
| BR, AC (US-016 trong specs) và ADR-010 sửa đổi | P3 — Quốc Anh | Đã hợp nhất PR `#360` |
| Dữ liệu, tài chính, "không migration" (§3, §7) | DB OWNER — Dũng | ☑ Đã ký (`@dungbim49`) |
| API và quyền truy cập (§5, §6) | P3 — Hiếu | ☑ Đã duyệt (`@DucHieu111` — PR `#360`, `#377`) |
| Kiểm tra độc lập từng AC trên bản phác thảo, cả hợp lệ lẫn bị từ chối | P4 — Trung Anh | Đã kiểm chứng qua CI `#377` / `#379` |

## 11. Tác động tới task khác

- **#315 (E4-F10-T2):** §5, §7, §9 phần API.
- **#316 (E4-F10-T3):** §8, seed, Playwright; đổi câu "máy chủ tự áp dụng" ở
  `BookingRequestForm.tsx`.
- **#295 (E4-F5-T3):** hoàn phiếu khi hủy dùng chung quy tắc §3; không đổi phần cấp phiếu.
