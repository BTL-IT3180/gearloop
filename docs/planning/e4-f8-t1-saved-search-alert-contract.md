# E4-F8-T1 · Hợp đồng đề xuất Cảnh báo tìm kiếm đã lưu (`US-014`)

> **Trạng thái:** `ĐỀ XUẤT P1 — CHƯA PHÊ DUYỆT` (issue [#308](https://github.com/BTL-IT3180/gearloop/issues/308), feature [#264](https://github.com/BTL-IT3180/gearloop/issues/264)).
> PR này **chỉ chứa tài liệu đặc tả & hợp đồng**, chưa có mã triển khai và chưa chạy migration DB.
> Chỉ bắt đầu `#309` (`E4-F8-T2`) và `#310` (`E4-F8-T3`) khi toàn bộ issue P0 đã đóng, kiểm thử tìm kiếm (`US-004`) và thông báo (`US-006`) đều đạt, và các bên liên quan ký duyệt bảng ở §9.

---

## 1. Bối cảnh, ngoại lệ hẹp đối với Watchlist & tuân thủ E-R6

1. **Ngoại lệ hẹp đối với quyết định loại Watchlist:**
   - Tại `docs/requirements/product-overview.md` §6 và `docs/planning/gearloop_project_plan.md` §1.1, nhóm từng loại nhóm story `US-W1…US-W9` (watchlist / danh sách theo dõi mở rộng) ra khỏi kế hoạch 6 tuần MVP.
   - Đề xuất `US-014` xin phê duyệt **một ngoại lệ hẹp duy nhất** cho Sprint 4: cho phép **Renter** chủ động lưu bộ lọc tìm kiếm (từ khóa, danh mục, khung ngày) để nhận thông báo in-app (`NTF-014`) khi có thiết bị phù hợp mới mở rảnh. Không mở rộng sang danh sách yêu thích, gợi ý AI, hay theo dõi hành vi người dùng.
2. **Tuân thủ quyền riêng tư `E-R6`:**
   - **Chỉ lưu sau khi đồng ý rõ ràng (explicit opt-in):** hệ thống chỉ lưu bản ghi cảnh báo khi Renter chủ động tích chọn xác nhận đồng ý (`consentAccepted = true`) và bấm nút **Lưu cảnh báo (`Save alert`)**.
   - **Không tự lưu ngầm:** tuyệt đối không tự động lưu lịch sử tìm kiếm, không lưu vị trí địa lý/GPS/IP, không thu thập thói quen sử dụng.
   - **Xóa thực sự khi hủy đăng ký:** khi Renter bấm **Hủy đăng ký (`Unsubscribe`)**, bản ghi bộ lọc đã lưu bị xóa khỏi `SavedSearchAlert` và dừng mọi thông báo mới cho cảnh báo đó.
3. **Không ưu đãi, không giữ ngày, không ưu tiên:**
   - Cảnh báo chỉ mang tính thông tin. Lưu cảnh báo **không** tạo mã giảm giá, **không** xếp hàng ưu tiên, và **không** khóa hay giữ ngày trên `CalendarDay`.
   - Khi Renter nhấn vào thiết bị từ thông báo để đặt thuê, luồng đặt thuê (`US-005`) vẫn bắt buộc kiểm tra lại lịch trống (`E-R1`) tại thời điểm giao dịch như bình thường.

---

## 2. Phạm vi & Giới hạn

- **Trong phạm vi:**
  - Tạo, liệt kê và xóa (hủy đăng ký) cảnh báo tìm kiếm của chính Renter đang đăng nhập.
  - Khớp tự động khi có thiết bị `ACTIVE` mới phù hợp hoặc khi lịch `CalendarDay` có đủ ngày `FREE` liên tục trong `[fromDate, toDate]`, phát **tối đa 1 thông báo `NTF-014` cho mỗi cặp `(alertId, itemId)`**.
  - Nút **Lưu cảnh báo (`Save alert`)** trên trang tìm kiếm `/items` và nút **Hủy đăng ký (`Unsubscribe`)** tại danh sách cảnh báo của Renter.
- **Ngoài phạm vi:**
  - Gửi email/SMS/push notification ra ngoài ứng dụng (chỉ dùng `Notification` in-app theo `US-006`).
  - Tự động gợi ý thiết bị bằng AI/ML hoặc lưu lịch sử tìm kiếm tự động.
  - Chia sẻ cảnh báo giữa nhiều người dùng hoặc cho `OWNER`/`ADMIN` xem bộ lọc riêng tư của Renter.

---

## 3. Quy tắc nghiệp vụ (`BR-014-01..05`) & Tiêu chí chấp nhận (`AC-014-01..06`)

### 3.1 Quy tắc nghiệp vụ (`BR-014`)
- **`BR-014-01` (Đồng ý chủ động & tuân thủ E-R6):** Chỉ tạo `SavedSearchAlert` khi Renter chủ động gửi `consentAccepted = true` kèm bộ lọc cụ thể (`fromDate`, `toDate`, tùy chọn `query`, `categoryId`). Không tự lưu lịch sử tìm kiếm hay vị trí.
- **`BR-014-02` (Riêng tư tuyệt đối theo Renter):** Chỉ `RENTER` có tài khoản `isActive = true` được tạo, xem và xóa cảnh báo của chính mình. `OWNER`, `ADMIN` và các `RENTER` khác bị chặn bằng `403 ERR-USR-008`.
- **`BR-014-03` (Khử trùng lặp 1 cảnh báo / thiết bị mới phù hợp):** Mỗi cảnh báo chỉ phát tối đa **một** thông báo `NTF-014` cho một thiết bị phù hợp mới (`UNIQUE(alertId, itemId)` trên `SavedSearchAlertDelivery`). Không phát lại khi cùng thiết bị đó cập nhật không liên quan.
- **`BR-014-04` (Không giữ ngày, không ưu đãi):** Cảnh báo không giữ lịch `CalendarDay`, không tạo ưu đãi hay quyền ưu tiên; khi đặt thuê phải kiểm tra lại lịch rảnh theo `E-R1` / `US-005`.
- **`BR-014-05` (Giới hạn dữ liệu & Hủy đăng ký tức thì):** `fromDate >= hôm nay`, `fromDate <= toDate`, tối đa `20` cảnh báo đang hoạt động mỗi Renter; khi Renter bấm `Unsubscribe` (`DELETE`), bản ghi cảnh báo bị xóa và ngừng phát `NTF-014` ngay lập tức.

### 3.2 Tiêu chí chấp nhận (`AC-014`)
- **`AC-014-01` (Happy Path — Lưu cảnh báo có đồng ý):** Renter đang hoạt động chọn bộ lọc hợp lệ (kể cả khi tìm kiếm hiện tại trả về 0 kết quả), tích xác nhận đồng ý lưu tiêu chí và bấm `Save alert` → `POST /api/saved-search-alerts` trả `201`, lưu `SavedSearchAlert` với `consentAcceptedAt` khác null, không giữ ngày và không phát thông báo giả khi chưa có thiết bị khớp.
- **`AC-014-02` (Exception — Chưa đồng ý opt-in):** Renter gửi `POST /api/saved-search-alerts` với `consentAccepted !== true` (hoặc bỏ trống) → trả `400 ERR-USR-005` ("Xác nhận đồng ý lưu tiêu chí tìm kiếm"), không ghi bản ghi nào vào DB.
- **`AC-014-03` (Khớp kết quả mới & Khử trùng lặp `NTF-014`):** Khi một thiết bị `ACTIVE` mới thỏa điều kiện `(query, categoryId, toàn bộ ngày trong [fromDate, toDate] đều FREE)` xuất hiện, hệ thống ghi đúng **1** `SavedSearchAlertDelivery` và phát đúng **1** thông báo `NTF-014` cho Renter; sự kiện lặp lại với cùng `(alertId, itemId)` không phát thêm `NTF-014`.
- **`AC-014-04` (Hủy đăng ký `Unsubscribe`):** Renter bấm `Unsubscribe` (`DELETE /api/saved-search-alerts/:id`) trên cảnh báo của mình → trả `200`, xóa bản ghi `SavedSearchAlert` (và delivery tracking liên quan); sau đó có thêm thiết bị khớp cũng không phát `NTF-014` mới; các thông báo `NTF-014` đã gửi trước đó trong hộp thư vẫn giữ nguyên.
- **`AC-014-05` (Phân quyền & Cô lập dữ liệu riêng tư):**
  - Chưa đăng nhập → `401 ERR-SYS-003`; tài khoản bị khóa → `403 ERR-USR-011`.
  - `OWNER` hoặc `ADMIN` gọi các endpoint `/api/saved-search-alerts*` → `403 ERR-USR-008`.
  - `RENTER B` gọi `GET /api/saved-search-alerts` không thấy cảnh báo của `RENTER A`; gọi `DELETE /api/saved-search-alerts/:idOfA` nhận `403 ERR-USR-008` và cảnh báo của `A` giữ nguyên.
- **`AC-014-06` (Kiểm tra lại lịch rảnh khi đặt thuê):** Khi Renter nhận `NTF-014` và bấm sang trang thiết bị để đặt thuê nhưng người khác đã đặt mất một ngày trong `[fromDate, toDate]`, `POST /api/bookings` vẫn từ chối bằng `409 ERR-USR-001` theo `E-R1`.

---

## 4. Phác thảo giao diện (Wireframe `Save alert` & `Unsubscribe`)

### 4.1 Nút `Save alert` trên trang tìm kiếm `/items`
```text
+-----------------------------------------------------------------------+
| Tìm kiếm thiết bị                                                     |
| [ Từ khóa: "Sony A7" ]  [ Danh mục: Máy ảnh ]  [ 25/12 -> 27/12 ]     |
|                                              [ Tìm kiếm ]             |
+-----------------------------------------------------------------------+
| (Trường hợp 0 kết quả hoặc muốn theo dõi thêm thiết bị mới)           |
| +-------------------------------------------------------------------+ |
| | Nhận thông báo khi có thiết bị phù hợp rảnh cho bộ lọc này        | |
| | [x] Tôi đồng ý lưu bộ lọc và khung ngày trên để nhận thông báo    | |
| |     in-app (không lưu lịch sử tìm kiếm hay vị trí; không giữ ngày)| |
| |                                                [ Save alert ]     | |
| +-------------------------------------------------------------------+ |
+-----------------------------------------------------------------------+
```
- Nút **Save alert** (`Lưu cảnh báo`) chỉ bật khi người dùng đã đăng nhập với vai `RENTER`, khung ngày hợp lệ và checkbox đồng ý đã được tích (hoặc hiện thông báo lỗi `ERR-USR-005` nếu bấm khi chưa tích).

### 4.2 Danh sách cảnh báo đã lưu & nút `Unsubscribe` (`/saved-alerts` hoặc tab trong `/notifications`)
```text
+-----------------------------------------------------------------------+
| Cảnh báo tìm kiếm đã lưu (2 / 20)                                     |
+-----------------------------------------------------------------------+
| 1. "Sony A7" · Máy ảnh & Quay phim · 25/12/2026 – 27/12/2026          |
|    Đã lưu lúc 19/12/2026 14:30                        [ Unsubscribe ] |
+-----------------------------------------------------------------------+
| 2. (Mọi từ khóa) · Dụng cụ & Sửa chữa · 28/12/2026 – 29/12/2026       |
|    Đã lưu lúc 19/12/2026 15:10                        [ Unsubscribe ] |
+-----------------------------------------------------------------------+
```
- Trạng thái rỗng: hiển thị thông điệp chưa có cảnh báo nào và liên kết quay lại `/items`.
- Khi bấm **Unsubscribe** (`Hủy đăng ký`): gọi `DELETE /api/saved-search-alerts/:id`, xóa dòng khỏi danh sách và hiện phản hồi đã hủy thành công.

---

## 5. Hợp đồng API đề xuất (triển khai ở `#309`)

> Lưu ý: chưa chỉnh sửa `docs/architecture/api-contract.md` trong PR này để tránh xung đột với các PR tài liệu đang mở; sẽ đồng bộ vào `api-contract.md` khi triển khai `#309`.

### 5.1 `POST /api/saved-search-alerts`
- **RBAC:** Chỉ `RENTER` đang hoạt động (`isActive = true`).
- **Request JSON:**
  ```json
  {
    "query": "Sony A7",
    "categoryId": 1,
    "fromDate": "2026-12-25",
    "toDate": "2026-12-27",
    "consentAccepted": true
  }
  ```
- **Validation:**
  - `consentAccepted`: bắt buộc `=== true` (sai/thiếu → `400 ERR-USR-005`).
  - `fromDate`, `toDate`: bắt buộc chuỗi ngày `YYYY-MM-DD`; `fromDate < hôm nay` → `400 ERR-USR-002`; `toDate < fromDate` → `400 ERR-USR-003`.
  - `query`: tùy chọn, chuỗi sau trim dài tối đa `100` ký tự (rỗng → `null`).
  - `categoryId`: tùy chọn, số nguyên dương tồn tại trong `Category` (không tồn tại → `400 ERR-USR-005`).
  - Vượt quá `20` cảnh báo đang hoạt động của Renter → `400 ERR-USR-005` (kèm thông điệp vượt giới hạn cảnh báo).
- **Response `201 Created`:**
  ```json
  {
    "data": {
      "id": 12,
      "query": "Sony A7",
      "categoryId": 1,
      "categoryName": "Máy ảnh & Quay phim",
      "fromDate": "2026-12-25",
      "toDate": "2026-12-27",
      "consentAcceptedAt": "2026-12-19T07:30:00.000Z",
      "createdAt": "2026-12-19T07:30:00.000Z"
    }
  }
  ```

### 5.2 `GET /api/saved-search-alerts`
- **RBAC:** Chỉ `RENTER` đang hoạt động; chỉ trả bản ghi có `renterId = actor.id`, sắp xếp `createdAt DESC, id DESC`.
- **Response `200 OK`:** `{ "data": [ ... ] }`.

### 5.3 `DELETE /api/saved-search-alerts/:id`
- **RBAC:** Chỉ `RENTER` đang hoạt động.
- **Quy tắc sở hữu:**
  - `:id` không hợp lệ → `400 ERR-USR-005`.
  - Không tồn tại bản ghi → `404 ERR-USR-004`.
  - Tồn tại nhưng `renterId !== actor.id` → `403 ERR-USR-008`.
- **Response `200 OK`:** `{ "data": { "id": 12, "unsubscribed": true } }`.

---

## 6. Thiết kế dữ liệu & Kế hoạch Migration DB (cần DB Owner phê duyệt)

> Mọi thay đổi schema dưới đây **chỉ là đề xuất**; tuyệt đối chưa tạo file migration trong PR này. Khi `#308` được phê duyệt (bao gồm chữ ký DB Owner `dungbim49`), `#309` sẽ tạo 1 migration duy nhất:

### 6.1 Model mới `SavedSearchAlert` & `SavedSearchAlertDelivery`
```prisma
model SavedSearchAlert {
  id                Int      @id @default(autoincrement())
  renterId          Int
  query             String?
  categoryId        Int?
  fromDate          DateTime @db.Date
  toDate            DateTime @db.Date
  consentAcceptedAt DateTime
  createdAt         DateTime @default(now())

  renter     User                       @relation(fields: [renterId], references: [id], onDelete: Restrict)
  category   Category?                  @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  deliveries SavedSearchAlertDelivery[]

  @@index([renterId, createdAt])
  @@index([categoryId, fromDate, toDate])
}

model SavedSearchAlertDelivery {
  id             Int      @id @default(autoincrement())
  alertId        Int
  itemId         Int
  notificationId Int?
  deliveredAt    DateTime @default(now())

  alert        SavedSearchAlert @relation(fields: [alertId], references: [id], onDelete: Cascade)
  item         Item             @relation(fields: [itemId], references: [id], onDelete: Restrict)
  notification Notification?    @relation(fields: [notificationId], references: [id], onDelete: Restrict)

  @@unique([alertId, itemId])
  @@index([itemId])
}
```

### 6.2 Ràng buộc SQL & Cập nhật `Notification.code`
1. **Ràng buộc khoảng ngày trên `SavedSearchAlert`:**
   ```sql
   ALTER TABLE "SavedSearchAlert"
     ADD CONSTRAINT "SavedSearchAlert_date_range_check"
     CHECK ("fromDate" <= "toDate");
   ```
2. **Mã thông báo mới `NTF-014` trên `Notification`:**
   - Cập nhật ràng buộc hiện hữu `Notification_code_valid_check` (tạo từ `20261130000000_add_booking_cancelled_and_notifications`) để bổ sung `'NTF-014'`:
   ```sql
   ALTER TABLE "Notification" DROP CONSTRAINT "Notification_code_valid_check";
   ALTER TABLE "Notification" ADD CONSTRAINT "Notification_code_valid_check" CHECK (
     "code" IN (
       'NTF-001', 'NTF-002', 'NTF-003',
       'NTF-005', 'NTF-006', 'NTF-007', 'NTF-008', 'NTF-009',
       'NTF-010', 'NTF-011', 'NTF-012', 'NTF-013', 'NTF-014'
     )
   );
   ```
3. **Nội dung hiển thị của `NTF-014`:** dựng động lúc đọc từ `itemId` (theo chuẩn `US-006`): *"Có thiết bị phù hợp với tìm kiếm đã lưu của bạn: {item.title}. Vui lòng kiểm tra lịch rảnh trước khi đặt thuê."* — kèm liên kết sang `/items/{itemId}`.

---

## 7. Kế hoạch kiểm thử & Xác nhận của người kiểm thử độc lập

Người kiểm thử độc lập: **Nguyễn Quốc Anh (`QuocAnh-Nguyen`, cặp P3)**. Các tình huống bắt buộc phải kiểm thử ở `#309` / `#310`:
1. **Đồng ý lưu (opt-in = true):** lưu thành công, có `consentAcceptedAt`, hiện trong danh sách cảnh báo của chính Renter.
2. **Chưa đồng ý lưu (opt-in = false / thiếu):** bị từ chối `400 ERR-USR-005`, không tạo bản ghi DB, không tự lưu ngầm khi chỉ bấm tìm kiếm.
3. **Không có kết quả phù hợp (0 results):** vẫn cho phép lưu cảnh báo thành công, không phát `NTF-014` giả; khi có thiết bị mới khớp xuất hiện thì phát đúng 1 `NTF-014`; chạy khớp lại không phát trùng.
4. **Truy cập cảnh báo của người khác:** `RENTER B` không nhìn thấy cảnh báo của `RENTER A` khi liệt kê, và bị chặn `403 ERR-USR-008` khi cố xóa cảnh báo của `A`; `OWNER`/`ADMIN` bị chặn `403 ERR-USR-008`.
5. **Hủy đăng ký (`Unsubscribe`):** xóa thành công, ngừng nhận `NTF-014` mới cho cảnh báo đã hủy.
6. **Không giữ ngày (`E-R1`):** nhận `NTF-014` nhưng ngày đã bị người khác đặt mất → `POST /api/bookings` vẫn trả `409 ERR-USR-001`.

---

## 8. Bảng phê duyệt (bắt buộc trước khi mở `#309` / `#310`)

| Hạng mục duyệt | Người / nhóm chịu trách nhiệm | Trạng thái |
| --- | --- | --- |
| Ngoại lệ hẹp Watchlist & BR (`E-R6`, `BR-014-01..05`) | P4 (`trunganhpham19`, `tt-dat`) & Toàn nhóm | Chờ duyệt |
| Hợp đồng API & Phân quyền (`RENTER` riêng tư) | P4 (`tt-dat`) & P3 (`DucHieu111`) | Chờ duyệt |
| Thiết kế DB & Kế hoạch Migration (`SavedSearchAlert`, `NTF-014` SQL CHECK) | DB Owner (`dungbim49`) | Chờ duyệt |
| Phác thảo giao diện & Kế hoạch kiểm thử độc lập | QA chéo P3 (`QuocAnh-Nguyen`) | Chờ duyệt |
