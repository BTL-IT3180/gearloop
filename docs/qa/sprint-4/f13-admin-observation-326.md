# Sprint 4 · F13 (#326) — Hồ sơ kỹ thuật và phiếu quan sát quản trị viên

**Phạm vi:** [#326](https://github.com/BTL-IT3180/gearloop/issues/326) (`E4-F13-T4 · Quan sát quản trị viên phân xử, xử lý tài khoản và xuất đúng nhật ký sự cố`).  
**Phụ trách:** Dũng (`@dungbim49`, P1) · **Kiểm tra chéo độc lập:** P4 (`@tt-dat`, `@trunganhpham19`) · **Điều phối người thử:** Hiếu (`@DucHieu111`, P3).  
**Mốc tham chiếu hiện tại:** [`1a9fb8e8813792f154e457c7534dcd2bd7811d9e`](https://github.com/BTL-IT3180/gearloop/commit/1a9fb8e8813792f154e457c7534dcd2bd7811d9e) (`main`, 20/12/2026). **Đây không phải SHA phát hành đã chốt (`#332`).**

---

## 1. Bằng chứng kỹ thuật & kiểm thử tự động trên `1a9fb8e`

Trên [CI run #50570123518](https://github.com/BTL-IT3180/gearloop/actions/runs/50570123518) (`unit`, `e2e`, `e2e-release`, `verify` đều PASS), ba luồng quản trị của `#326` được bảo vệ bởi mã nguồn và bộ kiểm thử tự động sau:

| Luồng nghiệp vụ | Mã nguồn & Endpoint chính | Kiểm thử tự động hiện có | Điểm cần đối chiếu khi quan sát người dùng |
| --- | --- | --- | --- |
| **Phân xử khiếu nại & chia tiền cọc** | `src/server/services/claim-review.service.ts`, `POST /api/admin/claims/[id]/review`, `POST /api/admin/claims/[id]/resolve`, `/disputes` | `e2e/claim-settlement.spec.ts`, `tests/claim-review.test.ts`, `tests/claim-settlement.test.ts`, `tests/claim-settlement-concurrency.test.ts`, `tests/claim-access.test.ts` | Tổng `amountAwardedVnd + amountReleasedVnd === heldVnd`, bắt buộc lý do quyết định, Admin tự giải thích được phần khấu trừ và hoàn lại |
| **Xử lý tài khoản & kiểm duyệt tin** | `src/server/services/admin-user.service.ts`, `src/server/services/admin-item.service.ts`, `/admin/users`, `/admin/items`, `/api/admin/users/[id]/lock`, `/api/admin/users/[id]/unlock` | `e2e/admin-user-lock.spec.ts`, `e2e/admin-item-moderation.spec.ts`, `tests/admin-user-moderation.test.ts`, `tests/admin-user-routes.test.ts`, `tests/admin-user-validation.test.ts`, `tests/admin-item-moderation.test.ts` | Kiểm tra lý do hợp lệ/không hợp lệ, khôi phục thao tác khi nhập lý do thiếu hoặc sai |
| **Tra cứu & xuất CSV nhật ký sự cố** | `src/server/services/admin-audit-export.service.ts`, `src/server/services/admin-audit.service.ts`, `/admin/audit-logs`, `/api/admin/audit-logs`, `/api/admin/audit-logs/export` | `e2e/admin-audit-export.spec.ts`, `tests/admin-audit-export-route.test.ts`, `tests/admin-audit-export.repository.test.ts`, `tests/admin-audit-export.service.test.ts`, `tests/admin-item-and-audit-routes.test.ts` | Lọc theo `fromDate`, `toDate`, `action`, `entityType`, `entityId`, `actorId` (streaming batch `500`); CSV khớp đúng danh sách sự cố chuẩn bị (không thừa, thiếu, trùng hay lộ định danh cá nhân ngoài phạm vi) |

---

## 2. Kịch bản & dữ liệu tách riêng cho buổi quan sát `#326`

Trước khi chạy quan sát trên SHA cuối `#332`, chuẩn bị tập dữ liệu tổng hợp tách riêng (không dùng tài khoản/dữ liệu thật):

1. **Khiếu nại đủ điều kiện phân xử:** Một lượt thuê ở trạng thái `RETURNED` có mục biên bản `RETURN` đánh dấu `NOT_OK`, đã giữ cọc (`DEPOSIT_HELD > 0`), đang có `DamageClaim` `OPEN` kèm bằng chứng ảnh/lý do để Admin tự xem, chuyển `UNDER_REVIEW` và ra quyết định chia cọc.
2. **Tài khoản đủ điều kiện xử lý:** Một tài khoản người dùng ở trạng thái `ACTIVE` không còn lượt thuê đang diễn ra (`ERR-USR-024` không chặn) để Admin thực hiện khóa/mở khóa kèm lý do; chuẩn bị sẵn ca thử nhập lý do ngắn/rỗng để quan sát khả năng tự sửa lỗi.
3. **Nhật ký `AuditLog` có dòng khớp và không khớp:** Nhiều dòng `AuditLog` khác nhau về ngày (`fromDate`/`toDate`), `action`, `entityType`, `entityId` để Admin lọc nhiều tiêu chí, thử sửa khoảng ngày đảo ngược/sai định dạng, rồi tải file CSV và đối chiếu từng dòng với danh sách sự cố chuẩn bị trước.

---

## 3. Phiếu quan sát độc lập (`A01`–`A04`) — chờ SHA cuối `#332`

**Quy tắc thực hiện:**
- Hiếu (`@DucHieu111`) mời người thử chưa viết các tính năng được quan sát; nếu P1 từng tham gia xây dựng một phần nào đó, cặp không tham gia sẽ thay thế vai trò quan sát ở phần đó.
- Chỉ giao mục tiêu tổng quát, **không hướng dẫn thao tác**; ghi nhận đầy đủ kiểm tra tiếp cận (điều hướng bàn phím `Tab`/`Shift+Tab`, viền focus nhìn thấy được, nhãn trường rõ ràng, tự sửa khi nhập lý do hoặc khoảng ngày sai).
- Không dùng số test tự động (`e2e/*.spec.ts`) thay cho lượt người thử thật.

| Mã lượt | Thiết bị | Trình duyệt | SHA cuối (`#332`) | Thời điểm (UTC+7) | Thời lượng | Tự hoàn thành? | Trợ giúp / Điểm vướng | Tiếp cận & sửa lỗi nhập liệu | Bằng chứng đã che dữ liệu | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `A01` | Máy tính | Chromium | *`[Chờ #332]`* | — | — | — | — | — | — | **Chưa chạy** |
| `A02` | Máy tính | Firefox | *`[Chờ #332]`* | — | — | — | — | — | — | **Chưa chạy** |
| `A03` | Điện thoại | Chromium | *`[Chờ #332]`* | — | — | — | — | — | — | **Chưa chạy** |
| `A04` | Điện thoại | Firefox | *`[Chờ #332]`* | — | — | — | — | — | — | **Chưa chạy** |

---

## 4. Cổng kiểm soát nghiệm thu

- **Không đóng `#326` hoặc `#269` chỉ dựa vào tài liệu chuẩn bị này.**
- Sau khi `#332` chốt SHA phát hành cuối, thực hiện đủ 4 lượt `A01`–`A04`, điền bảng kết quả + ảnh/video đã che dữ liệu nhạy cảm, đối chiếu từng dòng CSV xuất ra và xin xác nhận độc lập từ P4 (`@tt-dat`, `@trunganhpham19`) trước khi bỏ Draft PR này.
