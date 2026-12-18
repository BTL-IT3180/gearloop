# GearLoop #289 (`E4-F4-T3`) · Thiết kế điểm nhận đồ công khai (PickupPoint) — chờ duyệt

- **Issue:** [#289](https://github.com/BTL-IT3180/gearloop/issues/289) · Người soạn: Đức (`@Duc140610`).
- **Trạng thái:** ĐỀ XUẤT. Tài liệu này **không** tự phê duyệt; chưa có migration hay mã triển khai. Theo bước 1 của #289 và ADR-005, phần đổi cấu trúc cơ sở dữ liệu phải được **DB Owner (Dũng, `@dungbim49`)** duyệt trước khi làm phần phụ thuộc.
- **Mốc đối chiếu:** `main` tại `17cbf56`, ngày 18/12/2026.

## 1. Hiện trạng

| Hạng mục | Đặc tả | Code hiện tại |
| --- | --- | --- |
| Model `PickupPoint` | E-R8: bàn giao tại PickupPoint do Admin quản lý, không lưu/hiện địa chỉ nhà riêng | **Không có** trong `prisma/schema.prisma` |
| Trang chi tiết tin | AC-004-04, BR-004-03: liệt kê PickupPoint đã đăng ký | Không hiển thị; ghi chú "schema chưa có bảng PickupPoint" (`src/app/(app)/items/[id]/page.tsx:35`) |
| Đặt thuê | AC-005-10, BR-005-05: `pickup_point_id` bắt buộc, phải thuộc danh sách của tin | Form ghi "sẽ được chọn khi danh mục điểm bàn giao được kích hoạt" (`BookingRequestForm.tsx:275`); validation chỉ đọc `itemId`, `startDate`, `endDate` |
| Snapshot | BR-005-02: sao chép điểm PickupPoint vào Booking | `Booking` chỉ có snapshot tiền (`totalVnd`, `depositVnd`, voucher) |
| Bàn giao | BR-010-04: nhận đồ tại đúng PickupPoint đã chốt | Trang `/bookings/[id]/handover` không có địa điểm |

## 2. Quyết định cần duyệt

| Mã | Câu hỏi | Đề xuất | Phương án khác | Người duyệt |
| --- | --- | --- | --- | --- |
| P1 | Ai tạo và kiểm duyệt điểm? | **Admin** tạo điểm công khai với trạng thái `ACTIVE`/`INACTIVE` (E-R8 "do Admin quản lý"). "Đã kiểm duyệt" = `ACTIVE`. Owner không tự nhập địa chỉ. | Owner đề xuất điểm (`PENDING`) → Admin duyệt. Cần thêm luồng duyệt và UI, vượt phạm vi Sprint 4. | P2 (Hoàng/Bảo), Quốc Anh |
| P2 | Owner gắn điểm vào tin thế nào? | Bảng nối `ItemPickupPoint(itemId, pickupPointId)`; Owner chọn từ danh sách điểm `ACTIVE` (BR-005-05 "Owner đã chấp nhận"). | Một điểm cố định trên `Item` (cột `pickupPointId`). Đơn giản hơn nhưng trái "danh sách điểm" ở AC-004-04. | P2 |
| P3 | Lưu gì trên điểm? | Chỉ trường **công khai**: `name`, `publicAddress` (địa điểm công cộng, ví dụ "Cổng Parabol, ĐH Bách khoa Hà Nội"), `district`, `city`, `note?`. **Không có** trường địa chỉ riêng, toạ độ GPS hay số điện thoại, nên không thể lộ địa chỉ riêng tư ở bất kỳ bước nào. | Thêm cột riêng tư cho Admin. Không đề xuất vì #289 cấm lộ ở mọi bước. | DB Owner |
| P4 | Snapshot trên `Booking` | 4 cột: `pickupPointId Int?` (FK `Restrict`, để truy vết), `pickupPointName`, `pickupPointAddress`, `pickupPointArea` (`String?`). Sửa/khoá điểm gốc sau đó không đổi snapshot. | Lưu JSON `pickupPointSnapshot`. Khó ràng buộc CHECK và khó truy vấn. | DB Owner |
| P5 | Booking cũ (trước migration) không có điểm | Cột snapshot **nullable**; service bắt buộc có điểm cho booking **mới**. Booking cũ hiển thị "Chưa ghi nhận điểm nhận đồ (lượt thuê trước v2)". CHECK: 3 cột text cùng null hoặc cùng có giá trị. | Backfill một điểm mặc định cho booking cũ. Bịa dữ liệu lịch sử, không đề xuất. | DB Owner |
| P6 | Tin chưa gắn điểm nào | Tin vẫn hiển thị nhưng **không đặt được**: trả `ERR-USR-005` ("Điểm nhận đồ") và UI báo "Chủ thiết bị chưa chọn điểm nhận đồ". Seed gắn điểm cho mọi tin mẫu. | Ẩn tin khỏi tìm kiếm. Phải sửa thêm truy vấn #292. | P2, Quốc Anh |
| P7 | Mã lỗi khi điểm không thuộc tin | `ERR-USR-005` với trường "Điểm nhận đồ" (400), không tạo Booking/HOLD (AC-005-10). Không tiết lộ điểm đó thuộc tin nào. | Mã mới. Phải sửa error catalog và hợp đồng API. | Quốc Anh |

## 3. Schema đề xuất (chờ DB Owner)

```prisma
enum PickupPointStatus {
  ACTIVE
  INACTIVE
}

model PickupPoint {
  id            Int               @id @default(autoincrement())
  name          String            // VARCHAR(120), CHECK length(trim(name)) >= 3
  publicAddress String            // VARCHAR(255), địa điểm công cộng; không phải địa chỉ nhà
  district      String
  city          String
  note          String?           // VARCHAR(500), ví dụ "Gặp ở bãi gửi xe máy"
  status        PickupPointStatus @default(ACTIVE)
  createdById   Int               // Admin tạo điểm
  createdAt     DateTime          @default(now())
  updatedAt     DateTime          @updatedAt

  createdBy User              @relation(fields: [createdById], references: [id], onDelete: Restrict)
  items     ItemPickupPoint[]
  bookings  Booking[]

  @@index([status])
}

model ItemPickupPoint {
  itemId        Int
  pickupPointId Int
  createdAt     DateTime @default(now())

  item        Item        @relation(fields: [itemId], references: [id], onDelete: Cascade)
  pickupPoint PickupPoint @relation(fields: [pickupPointId], references: [id], onDelete: Restrict)

  @@id([itemId, pickupPointId])
  @@index([pickupPointId])
}

// Thêm vào Booking
//   pickupPointId      Int?
//   pickupPointName    String?
//   pickupPointAddress String?
//   pickupPointArea    String?   // "district, city"
//   pickupPoint PickupPoint? @relation(fields: [pickupPointId], references: [id], onDelete: Restrict)
```

**Migration** `2026122xxxxxxx_add_pickup_points` (một migration, chỉ thêm):

1. Tạo enum, `PickupPoint`, `ItemPickupPoint` với CHECK độ dài như chú thích trên.
2. Thêm 4 cột nullable vào `Booking` và CHECK `("pickupPointName" IS NULL) = ("pickupPointAddress" IS NULL) AND ("pickupPointName" IS NULL) = ("pickupPointArea" IS NULL)`.
3. Mở rộng hàm trigger hiện có `check_booking_links()` (tạo ở `20261101…`, sửa gần nhất ở `20261214000000_protect_booking_voucher_snapshots`): thêm `pickupPointId`, `pickupPointName`, `pickupPointAddress`, `pickupPointArea` vào nhóm cột snapshot bất biến khi `UPDATE`, giống cách đang khoá `totalVnd`, `depositVnd`, `voucherDiscountVnd`, `appliedVoucherId`.
4. Không backfill dữ liệu cũ (P5). Rollback: các bảng/cột mới không được code cũ đọc, có thể bỏ khi chưa có booking nào dùng.

## 4. Luồng và kiểm tra trên máy chủ

1. **Chi tiết tin** (`getPublicItemDetail`): trả `pickupPoints: { id, name, publicAddress, area, note }[]`, chỉ gồm điểm `ACTIVE` **gắn với chính tin đó**, sắp theo `name`. Không trả `createdById` hay trường nào khác.
2. **Đặt thuê** (`createBookingRequest`): nhận thêm `pickupPointId` (bắt buộc). Trong cùng transaction đang khoá tin, đọc `ItemPickupPoint` join `PickupPoint` với `itemId` của tin và `status = ACTIVE`, rồi ghi 4 cột snapshot cùng lúc tạo Booking. Không khớp thì `ERR-USR-005`, không tạo Booking, CalendarDay hay HOLD. Thứ tự lỗi đặt sau kiểm tra tin/ngày hiện có để không đổi hành vi cũ.
3. **Bàn giao và danh sách đơn**: hiển thị snapshot (`pickupPointName`, `pickupPointAddress`, `pickupPointArea`), **không** join lại điểm gốc.
4. **Seed**: 3 điểm công khai do Admin tạo; mỗi tin mẫu gắn 1–2 điểm.

## 5. Ví dụ (đề xuất)

- **P-A (Renter, đặt hợp lệ).** Tin `#12` gắn điểm `#1` "Cổng Parabol ĐHBK" và `#2` "Sảnh A Vincom Bà Triệu" · `R1` đặt 20–21/12 với `pickupPointId = 2` · Booking lưu `pickupPointName = "Sảnh A Vincom Bà Triệu"` cùng địa chỉ và khu vực · trang bàn giao hiện đúng snapshot đó.
- **P-B (Renter, điểm của tin khác).** Điểm `#3` chỉ gắn tin `#15` · `R1` đặt tin `#12` với `pickupPointId = 3` · `ERR-USR-005` "Điểm nhận đồ"; không có Booking, `CalendarDay` vẫn `FREE`, không có `DepositLedger`.
- **P-C (Admin sửa điểm gốc).** Sau P-A, Admin đổi tên điểm `#2` hoặc chuyển `INACTIVE` · Booking của P-A vẫn hiện tên cũ; tin `#12` không còn liệt kê điểm `#2`; yêu cầu đặt mới với `#2` → `ERR-USR-005`.
- **P-D (Booking cũ).** Booking tạo trước migration · 4 cột null · trang bàn giao hiện "Chưa ghi nhận điểm nhận đồ (lượt thuê trước v2)".

## 6. Kiểm thử theo điều kiện nghiệm thu #289

| Điều kiện | Kiểm thử dự kiến |
| --- | --- |
| Trang chi tiết chỉ có điểm đã kiểm duyệt thuộc tin | Repository/service: tin gắn 1 điểm `ACTIVE`, 1 điểm `INACTIVE`, cộng 1 điểm `ACTIVE` của tin khác → chỉ trả 1 điểm. JSON không có khoá ngoài danh sách trường công khai. |
| Mã điểm của tin khác bị từ chối, không tạo lượt thuê | Integration trên PostgreSQL: P-B, đối chiếu số dòng `Booking`, `CalendarDay`, `DepositLedger` trước/sau. Thêm trường hợp thiếu `pickupPointId` và điểm `INACTIVE`. |
| Snapshot đúng; sửa điểm gốc không đổi địa điểm | P-A rồi P-C; thử `UPDATE` trực tiếp cột snapshot → `check_booking_links()` từ chối (`23514`). |
| Bằng chứng phản hồi, dữ liệu, giao diện; không lộ địa chỉ riêng | Ảnh chụp trang chi tiết, form đặt và trang bàn giao; E2E kiểm tra luồng đặt có chọn điểm. Schema không có cột riêng tư (P3). |

## 7. Chia PR sau khi được duyệt (mỗi PR ≤ ~300 dòng)

1. **Schema + migration + seed** (`dungbim49` duyệt và merge theo ADR-005).
2. **Server**: repository/service chi tiết tin và đặt thuê, validation `pickupPointId`, test integration.
3. **UI**: danh sách điểm ở trang chi tiết, ô chọn điểm trong form đặt, snapshot ở danh sách đơn và trang bàn giao, E2E.

Việc ngoài #289: giao diện Admin quản lý điểm và giao diện Owner chọn điểm cho tin (gắn với #291 sửa tin). Trong Sprint 4 dùng seed. Cần nhóm xác nhận có tách issue riêng hay không.

**Phụ thuộc:** #290 (bàn giao theo giai đoạn) dùng snapshot ở mục 4.3. #292 không cần đổi nếu giữ P6.

## 8. Người duyệt

| Vai trò | Người | Phạm vi | Trạng thái |
| --- | --- | --- | --- |
| DB Owner | Dũng (`@dungbim49`) | P3, P4, P5, mục 3 | ☐ Chờ duyệt |
| Cặp phụ trách E4-F4 | P2 (`@bv09`, `@Smo1brainer`) | P1, P2, P6, mục 7 | ☐ Chờ duyệt |
| Chính sách/lỗi | Quốc Anh (`@QuocAnh-Nguyen`) | P1, P6, P7 | ☐ Chờ duyệt |
