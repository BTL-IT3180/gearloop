# GearLoop v2 · Bảng kiểm nghiệm thu và đối chiếu bằng chứng (`checklist_ver2` — #331)

- **Issue:** [#331](https://github.com/BTL-IT3180/gearloop/issues/331) (`E4-F14-T1`) · **Phụ trách:** Nguyễn Hồng Đức (`@Duc140610`, P1) · **Đối chiếu độc lập:** Vũ Đức Hiếu (`@DucHieu111`, P3) · **Kiểm tra chéo:** P4 (`@tt-dat`, `@trunganhpham19`).
- **Mốc tham chiếu hiện tại (bản dựng trước đóng băng):** `d1c8bd9` (`main`, 21/12/2026).
- **SHA phát hành v2.0.0 đã chốt (`#332`):** *`[CHỜ ĐÓNG BĂNG MÃ TẠI #332]`* — **chưa được phép phát hành `#335` khi chưa điền SHA cuối và chữ ký xác nhận độc lập.**
- **Nguyên tắc dữ liệu:** Mọi bằng chứng đã che thông tin riêng tư (không email/mật khẩu/token/URL kết nối thật). Các mục chưa chốt được ghi rõ **Chờ xác nhận** thay vì điền trước.

---

## 1. So sánh phần A–C (v1 `v1.0.0` → ứng viên v2)

Nguồn đối chiếu: [e4-f6-t4-traceability-reconciliation.md](./e4-f6-t4-traceability-reconciliation.md), [bao-cao-302.md](./bao-cao-302.md), [f13-p4-validation.md](../qa/sprint-4/f13-p4-validation.md), [qa-328-acceptance-evidence.md](../testing/qa-328-acceptance-evidence.md).

| Hạng mục | Thực trạng v1 (`v1.0.0`, `b328f68`) | Cải thiện đã hợp nhất lên `main` cho v2 | PR / Tài liệu dẫn chứng | Trạng thái đối chiếu trên SHA cuối |
| --- | --- | --- | --- | --- |
| **A1 · Cấu trúc & phân tầng** | Đã phân lớp App/Service/Repository nhưng còn một số quy tắc nằm rải rác | Tách `actor.ts`, `booking-rules.ts`, `booking-effects.ts`, `booking-lock.ts`, chuẩn hóa import và cập nhật `design-patterns.md` | `#362` (`0ae54d2`) | Chờ Hiếu xác nhận trên SHA cuối |
| **A2 · Tài liệu thiết kế** | UML/wireframe đưa vào muộn, lệch đường dẫn và số lượng model | Kiểm kê toàn bộ docs (`#363`), đồng bộ `api-contract.md` + ADR (`#380`, `#402`), truy vết đầy đủ (`#386`), cập nhật bộ sơ đồ UML/ERD & `database-design.md` (`#388`), đối chiếu 18 wireframe (`#373`) | `#363`, `#373`, `#380`, `#386`, `#388`, `#402` | Chờ Hiếu xác nhận trên SHA cuối |
| **A3 · Quy trình Git & PR** | 42/59 commit qua PR; 12–14/42 gắn issue; 5/42 nhánh dạng số | Bổ sung mẫu PR & quy ước (`#336`) và script đối chiếu SHA (`scripts/git-evidence.mjs`); mẫu tạm tại `1c0ec69` ghi nhận 18/18 commit qua PR, **chờ đo lại `#302` trên SHA cuối `#332`** (chưa kết luận tỷ lệ 100% trước khi chốt SHA) | `#336`, [bao-cao-302.md](./bao-cao-302.md) | Chờ chạy lại `#302` sau `#332` |
| **A4 · Kiểm thử tự động** | Có unit + E2E nhưng thiếu E2E đặt thuê thật, thiếu guard DB test | **Đã gộp trên `main`:** E2E đặt thuê thật (`#368`), guard DB kiểm thử (`#369`), sửa flaky `items.spec.ts` (`#385`), sửa flaky `claim-settlement.spec.ts` (`#398`), E2E owner claim reload (`#403`), cô lập test `AuditLog` (`#404`), E2E đầy đủ `US-014..018` (`#379`, `#382`, `#391`, `#392`, `#394`, `#397`) | `#368`, `#369`, `#379`, `#382`, `#385`, `#391`, `#392`, `#394`, `#397`, `#398`, `#403`, `#404`, [qa-328-ac-matrix.csv](../testing/qa-328-ac-matrix.csv) | Chờ chạy lại toàn bộ trên SHA cuối |
| **A5 · CI & Đóng gói phát hành** | CI chỉ chạy dev server, chưa kiểm thử Docker release image | Bổ sung job `e2e-release` kiểm thử trực tiếp Docker release image trong CI (`#341`), loại tệp sinh thừa khỏi Git/Docker (`#339`) | `#339`, `#341` | Chờ xác nhận bản dựng sạch `#333` |
| **A6 · Phụ thuộc & Bảo mật** | Chưa ghim SHA Actions / Docker digest; ảnh biên bản chưa khóa riêng tư | Rà soát phụ thuộc, ghim Actions theo SHA & image theo digest (`#340`); phân quyền riêng tư ảnh biên bản (`#337`), dọn tệp mồ côi (`#338`), khóa bất biến biên bản ở DB (`#353`) | `#337`, `#338`, `#340`, `#353` | Chờ Hiếu xác nhận trên SHA cuối |
| **B · Xử lý lỗ hổng P0/P1** | Còn hở guard route, Q9 khóa/ẩn, auto-release cọc, thiếu điểm nhận đồ & OTC | Đóng toàn bộ `E4-F2..F5`: ma trận Q9 (`#344`, `#346`), guard route (`#349`), lịch sử & auto-release cọc (`#350`), mở/phân xử khiếu nại (`#358`, `#359`), chỉnh sửa/khóa lịch (`#352`, `#372`), ảnh & tình trạng (`#364`), điểm nhận đồ (`#371`, `#375`), OTC bàn giao (`#376`), thông báo & hủy 48h/Admin (`#345`, `#347`, `#365`, `#370`) | `E4-F2..F5` (đã đóng 100%) | Đã hợp nhất trên `main` |
| **C · Mở rộng đề xuất Sprint 4** | 13 story nền `US-001..013` | Đã duyệt Contract & hợp nhất trọn bộ trên `main`: `US-014` (`#384`, `#389`, `#391`, `#394`), `US-015` (`#378`, `#387`, `#397`), `US-016` (`#360`, `#377`, `#379`), `US-017` (`#374`, `#381`, `#382`), `US-018` (`#383`, `#390`, `#392`) | `E4-F8..F12` (đã hợp nhất 100%) | Chờ ký xác nhận trên SHA cuối |

---

## 2. Đối chiếu kết quả theo từng User Story & AC

Ma trận chi tiết **144 dòng** dùng để truy vết đầy đủ được quản lý tại [qa-328-ac-matrix.csv](../testing/qa-328-ac-matrix.csv) (nguồn: [qa-328-acceptance-evidence.md](../testing/qa-328-acceptance-evidence.md)):
- **15** task cấp L3 của Epic 0.
- **95** mã AC đánh số của v1 (`US-001..013`), trong đó **`94`** mã còn hiệu lực theo R3 (`AC-007-04` đã rút theo Q3; hồ sơ cũ `92` trừ thêm `AC-005-09` và `AC-009-04` cùng phụ thuộc `EXPIRED`).
- **34** mã AC mới (`US-014..018`: 6/8/8/6/6) thuộc phạm vi **đề xuất Sprint 4**, không cộng vào mẫu số nghiệm thu v1.
- Lưu ý: ca đặt thuê thật trong `#395` (`#328`) chỉ là bằng chứng kỹ thuật trên mốc `23a9028`, **không thay cho chữ ký xác nhận độc lập trên SHA cuối `#332`**.

| Nhóm Story | Phạm vi AC | Phụ trách chính | Issue / PR bằng chứng chính | Kết luận kỹ thuật hiện tại | Xác nhận độc lập (`@DucHieu111`) |
| --- | --- | --- | --- | --- | --- |
| **US-001** Đăng nhập & RBAC | 6 AC | P4 (`tt-dat`, `trunganhpham19`) | `#279` (`#349`), `#343` | Đạt trên CI & unit/E2E | Chờ ký trên SHA cuối |
| **US-002 / US-003** Đăng & quản lý tin | 16 AC | P2 (`bv09`, `Smo1brainer`) · P1/P3 hỗ trợ | `#287` (`#352`), `#288` (`#364`), `#291` (`#372`), `#385`, `#401`, `#406` | Đạt trên CI & unit/E2E (đã thêm chọn điểm nhận đồ `#401`, chống gửi trùng `#406`) | Chờ ký trên SHA cuối |
| **US-004** Tìm kiếm & điểm nhận đồ | 7 AC | P3 · P1 hỗ trợ | `#289` (`#371`, `#375`), `#323` (`#393`) | Đạt trên CI & kiểm tra P4 | Chờ ký trên SHA cuối |
| **US-005 / US-006 / US-007** Đặt, thông báo, duyệt | 20 AC | P3 & P1 | `#293` (`#345`), `#294` (`#347`), `#303` (`#368`), `#328` (`#395`) | Đạt trên CI; ca booking thật `#395` mới xác minh trên `23a9028` | Chờ ký trên SHA `#332` |
| **US-008** Hủy lượt thuê & chính sách | 7 AC | P1 (`dungbim49`, `Duc140610`) | `#277` (`#342`), `#295` (`#365`, `#370`) | Đạt trên CI & kiểm tra chéo | Chờ ký trên SHA cuối |
| **US-009** Sổ cái cọc & tự hoàn 48h | 11 AC | P4 (`tt-dat`) | `#284` (`#350`) | Đạt trên CI & unit/E2E | Chờ ký trên SHA cuối |
| **US-010 / US-011** Bàn giao nhận–trả, ảnh, OTC | 12 AC | P2 · P1/P3 hỗ trợ | `#281` (`#337`), `#282` (`#338`), `#283` (`#353`), `#290` (`#376`), `#405` | Đạt trên CI & unit/E2E (đã thêm nút xem mã OTC cho đơn `APPROVED` `#405`) | Chờ ký trên SHA cuối |
| **US-012 / US-013** Tranh chấp & quản trị | 16 AC | P4 & P2 · P3 hỗ trợ | `#278` (`#344`), `#280` (`#346`), `#285` (`#358`), `#286` (`#359`), `#398`, `#403`, `#404` | Đã hợp nhất trên `main` (`#398` chống flaky, `#403` E2E reload, `#404` cô lập test `AuditLog`) | Chờ ký trên SHA cuối |
| **US-014** Cảnh báo tìm kiếm đã lưu | 6 AC | P4 (`trunganhpham19`, `tt-dat`) | `#308` (`#384`), `#309` (`#389`), `#310` (`#391`, `#394`) | Đạt trên CI & E2E | Chờ ký trên SHA cuối |
| **US-015** Đánh giá hai chiều | 8 AC | P3 (`DucHieu111`) | `#311` (`#378`), `#312` (`#387`), `#313` (`#397`), [mutual-review-ac-matrix.md](../testing/mutual-review-ac-matrix.md) | Đạt trên CI & E2E | Chờ ký (khác tác giả) |
| **US-016** Ví voucher & chọn phiếu | 8 AC | P1 (`Duc140610`, `dungbim49`) | `#314` (`#360`), `#315` (`#377`), `#316` (`#379`) | Đã hợp nhất trên `main` (`#379`), đạt trên CI & E2E | Chờ ký trên SHA cuối |
| **US-017** Thống kê sử dụng đồ | 6 AC | P1 (`Duc140610`) | `#317` (`#374`), `#318` (`#381`), `#319` (`#382`) | Đạt trên CI & E2E | Chờ ký trên SHA cuối |
| **US-018** Xuất nhật ký kiểm tra CSV | 6 AC | P4 (`tt-dat`) · P1 hỗ trợ | `#320` (`#383`), `#321` (`#390`), `#322` (`#392`) | Đạt trên CI & E2E | Chờ ký trên SHA cuối |

---

## 3. Bằng chứng người dùng, CI, môi trường sạch, rollback & video demo

| Hạng mục bắt buộc | Trạng thái | Liên kết / Bằng chứng | Ghi chú chặn phát hành |
| --- | --- | --- | --- |
| **CI tổng hợp (`unit`, `e2e`, `e2e-release`, `verify`) trên SHA cuối** | Chờ SHA `#332` | *`[Điền link GitHub Actions run trên SHA cuối]`* | Bắt buộc PASS 100% không bỏ qua |
| **Quan sát vai Khách (`#323` · `#393`)** | Chờ quan sát độc lập | [f13-p4-validation.md](../qa/sprint-4/f13-p4-validation.md) | Mới có 4 tổ hợp tự động (khung điện thoại mô phỏng), chưa có lượt người thật → **không tính là đã nghiệm thu** |
| **Quan sát vai Chủ đồ (`#325`)** | Chờ quan sát độc lập | [#325 báo cáo kỹ thuật](https://github.com/BTL-IT3180/gearloop/issues/325#issuecomment-7879287431) | Đã đóng sau báo cáo kỹ thuật, nhưng chưa có lượt người thật, thiết bị/thời lượng hay kết quả sau tải lại trên SHA cuối → **không tính là đã nghiệm thu** |
| **Quan sát vai Người thuê & Admin (`#324`, `#326`) & sửa lỗi (`#329`/`#330`)** | Đang hoàn tất | `#324`, `#326` (PR `#400` *Draft*), `#329` (`#398`, `#401`, `#403`, `#404`, `#405`, `#406` đã merge), `#330` *(đang mở)* | Mọi lỗi P0/P1/P2 đã sửa trên `main` cần người thử gốc xác nhận lại ở `#330` |
| **Kiểm chứng môi trường sạch & thử migration (`#333`)** | Chờ SHA `#332` | Hướng dẫn cài & đặt lại: [setup.md](../guides/setup.md), [demo-seed-checklist.md](../guides/demo-seed-checklist.md) | Dũng (`@dungbim49`) chạy lại trên máy/DB sạch với SHA cuối |
| **Kế hoạch khôi phục (Rollback)** | Đã có tài liệu nền | 1. Quay lại mã nguồn ổn định `v1.0.0` (`b328f68`) hoặc tag Docker image trước đó.<br>2. Khôi phục bản sao lưu PostgreSQL (`pg_dump` trước khi chạy `prisma migrate deploy`) vì migration v2 có ràng buộc bổ sung (`PickupPoint`, `Review.targetId`, `SavedSearchAlert`, `Notification_code_valid_check`).<br>3. Chạy lại kiểm tra healthcheck `/api/health` và smoke test đăng nhập/tìm kiếm. | Cần Dũng kiểm chứng bước khôi phục trong `#333` |
| **Video trình diễn nhiều vai trò (`#334`)** | Đã có kịch bản, chưa quay | Kịch bản 7:15: [demo-script-sprint-4.md](../guides/demo-script-sprint-4.md) · Link video: *`[Điền URL đã che dữ liệu sau khi quay trên SHA cuối]`* | Quay sau khi `#332` chốt SHA & `#333` đạt |
| **Đối chiếu Git theo SHA cuối (`#302`)** | Đã có bản tạm tới `1c0ec69` | [bao-cao-302.md](./bao-cao-302.md) · `node scripts/git-evidence.mjs v1.0.0 <SHA_CUOI>` | Chạy lại đúng 1 lần sau khi `#332` đóng băng mã |

---

## 4. Điểm chặn hiện tại trước khi cho phép `#335` phát hành `v2.0.0`

> **Cổng kiểm soát (`#331` → `#335`):** Hiện tại **CHƯA ĐỦ ĐIỀU KIỆN PHÁT HÀNH** cho tới khi đóng hết 4 điểm sau *(mục hợp nhất `#379` & `#398` cùng các bản sửa `#401`–`#406` đã xong trên `main` `d1c8bd9`)*:
1. Hoàn tất `#326` (quan sát Admin — Dũng, PR `#400`) và `#330` (người thử gốc xác nhận lại sau sửa lỗi `#329` — Hiếu).
2. Chốt SHA đóng băng mã `v2.0.0` tại `#332` (Quốc Anh) và chạy lại `#302` trên SHA đó.
3. Hoàn tất kiểm chứng môi trường sạch + thử migration/rollback tại `#333` (Dũng).
4. Quay video demo trên đúng SHA cuối và hoàn tất chữ ký xác nhận độc lập của Hiếu (`#334`, `#331`) + kiểm tra chéo P4.

---

## 5. Chữ ký đối chiếu & phê duyệt độc lập (điền sau khi chốt SHA `#332`)

| Vai trò | Thành viên | Phạm vi xác nhận | SHA đối chiếu | Kết luận |
| --- | --- | --- | --- | --- |
| Lập bảng kiểm (`#331`) | Nguyễn Hồng Đức (`@Duc140610`) | Tổng hợp bảng kiểm, dẫn chứng PR/issue, mục chặn | `d1c8bd9` *(tạm)* | Đã lập khung — chờ SHA cuối |
| Đối chiếu độc lập (`#331`) | Vũ Đức Hiếu (`@DucHieu111`) | Đối chiếu báo cáo ↔ lần chạy CI thật ↔ SHA cuối, xác nhận không mâu thuẫn | *`[Chờ #332]`* | Chưa ký |
| Kiểm tra chéo độc lập (P4) | Trần Tiến Đạt (`@tt-dat`) / Phạm Trung Anh (`@trunganhpham19`) | Kiểm tra chéo DoD của `#331` (không tự duyệt phần mình làm) | *`[Chờ #332]`* | Chưa ký |
