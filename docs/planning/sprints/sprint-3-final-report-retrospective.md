# GearLoop — Báo cáo Tổng kết Sprint 3, Báo cáo Cuối Dự án & Retrospective

- **Dự án:** GearLoop — Sàn cho thuê thiết bị ngang hàng (IT3180 — Nhập môn Công nghệ phần mềm, Nhóm 7)
- **Người tổng hợp:** Vũ Đức Hiếu (`DucHieu111`, Pair P3 / Pod D QA)
- **Ngày lập báo cáo:** 14/12/2026 (đối chiếu code thực tế trên nhánh `main` @ `15d8051`)
- **Tham chiếu kế hoạch:** [gearloop_project_plan.md](../gearloop_project_plan.md) · [backlog.md](../backlog.md) · [ROADMAP.md](./ROADMAP.md) · [Phụ lục C Traceability Matrix](../../user-stories/gearloop_user_story_specs.md#phụ-lục-c--truy-vết-story--rule--ac--ma-trận-truy-vết-codetest-traceability-matrix)

---

## 1. Tổng hợp kết quả Sprint 3 (Epic 3 — Hoàn tất vòng đời, QA & Demo)

### 1.1 Tính năng đã triển khai trong Sprint 3 (đối chiếu PR & commit thực tế trên `main`)

1. **Bàn giao nhận & trả thiết bị (`E3-F1` / `US-010` & `E3-F2` / `US-011` — PR `#236`):**
   - Triển khai `ConditionReport` kép (`PICKUP`, `RETURN`) kèm snapshot checklist theo danh mục (`ConditionReportEntry`), ghi chú khuyết tật (`NOT_OK`), upload ảnh JPG/PNG có kiểm tra magic bytes, dung lượng ≤ 5 MB, giới hạn 1–10 ảnh và dấu thời gian chụp `capturedAt` (`src/lib/validation/condition-report.ts`, `upload.service.ts`, `condition-report.service.ts`).
   - API: `GET /api/bookings/[id]/handover`, `POST /api/bookings/[id]/pickup`, `POST /api/bookings/[id]/return`, `POST/GET /api/uploads/condition-photos/*`.
   - UI: trang `/bookings/[id]/handover` (`ConditionReportForm.tsx`, `ConditionReportView.tsx`), phát `NTF-007` khi nhận đồ và `NTF-008` + ghi `returnedAt` (DB trigger) + mốc đếm ngược 48h khi trả đồ.
2. **Tự động giải phóng cọc 48h & Hoàn tất vòng đời hủy/từ chối (`E2-F5-T4` PR `#232` & `E2-F5-T5` PR `#237`, ADR-009/010):**
   - `deposit-history.service.ts` thực hiện reconciliation-on-read: sau 48h (`claim_window_hours`) kể từ `returnedAt` nếu không có `DamageClaim`, tự động ghi `RELEASE`, chuyển `RETURNED -> CLOSED`, ghi `AuditLog` (`ledger.auto_release`) và phát `NTF-009`.
   - `booking.service.ts` áp dụng `RELEASE` khi từ chối/hủy trước `PICKED_UP` (`ADR-009`), đồng thời bổ sung model `RentalVoucher` (voucher giảm 10% tự áp dụng một lần khi Owner hủy đơn `APPROVED`) và trường `rentalRefundPolicyVnd` (`ADR-010`, kèm trigger bảo vệ snapshot ở migration `20261214000000`).
3. **Hàng đợi & đối chiếu khiếu nại cho Admin (`E3-F3` / `US-012` phần xem xét — PR `#233`):**
   - Triển khai trang `/disputes`, `/disputes/[id]` và API `POST /api/admin/claims/[id]/review` (`claim-review.service.ts`, `claim.repository.ts`) cho phép Admin xem hàng đợi khiếu nại chờ xử lý, chuyển `OPEN -> UNDER_REVIEW` và đối chiếu song song 2 biên bản `PICKUP` & `RETURN`.
4. **Kiểm toán kiến trúc, Design Patterns & Bộ sơ đồ UML/ERD (`PR #246`, `PR #250`):**
   - Hoàn thiện bộ 15 UML + 3 ERD view trong `docs/architecture/diagrams/`, bổ sung `design-patterns.md`, `ADR-009`, `ADR-010`.
   - Đã rà soát và đồng bộ 3 sơ đồ trọng tâm (`activity-booking-approval`, `activity-booking-cancellation`, `class-rental-domain`) với `ADR-009`/`ADR-010` và `RentalVoucher`.
5. **Chưa hoàn thiện trong Sprint 3 (tồn đọng minh bạch):**
   - `US-012` phần phân xử trừ/hoàn cọc (`POST /api/admin/claims/:id/resolve` và luồng mở claim từ UI/API) chưa được ghép route/UI (`GAP-S3-01`).
   - `US-013` các route quản trị `/admin/users`, `/api/admin/users/*`, `/api/admin/items/*` chưa được triển khai; hiện mới có nền DB/Auth (`User.isActive`, `ItemStatus.SUSPENDED`, `AuditLog` append-only) (`GAP-S3-02`).

### 1.2 Kết quả QA & Regression Sprint 3

- **Cổng kiểm tra tự động trên `main` (`15d8051`):** GitHub Actions CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807) đạt **100% PASS** trên cả 3 job (`unit`, `e2e`, `verify`):
  - `npm run lint` ✅ · `prisma migrate deploy` + `npm run db:seed` ✅ · `npm run build` ✅ · `npm run typecheck` ✅
  - **Vitest (`npm test`):** **401 case trên 31 tệp** ✅ (chạy cùng PostgreSQL 16 thực tế cho các suite DB).
  - **Playwright E2E (`npm run test:e2e`):** **29 case trên 11 tệp** ✅ (gồm toàn bộ hành trình từ auth, tạo/tìm tin, đặt/duyệt/hủy booking, nhận/trả đồ upload PNG, đến thông báo).
- **Tài liệu QA & kiểm thử đã đồng bộ:** [test-cases.md](../../testing/test-cases.md), [test-execution-report.md](../../testing/test-execution-report.md), [test-plan-sprint-1.md](../../testing/test-plan-sprint-1.md), [bug-log-sprint-3.md](../../testing/bug-log-sprint-3.md), [regression-checklist-s3.md](../../testing/regression-checklist-s3.md), [qa-cross-us010-us011.md](../../testing/qa-cross-us010-us011.md), [qa-us013-edge-cases.md](../../testing/qa-us013-edge-cases.md), [qa-cross-us013-regression.md](../../testing/qa-cross-us013-regression.md).
- *(Lưu ý trung thực: trên máy trạm Windows kiểm tra ngày 14/12/2026 không có sẵn Node.js/Docker/PostgreSQL nên kết quả chạy tự động được xác nhận trực tiếp qua CI run `#49315019807` trên commit `15d8051` kết hợp kiểm kê tĩnh mã nguồn.)*

---

## 2. Báo cáo Tổng kết Toàn dự án GearLoop qua 3 Sprint

### 2.1 Kiến trúc & Dữ liệu đạt được

- **Stack & Kiến trúc:** Next.js 15 App Router (TypeScript strict), Tailwind CSS v4, Prisma + PostgreSQL 16, Auth.js Credentials + bcrypt + JWT `httpOnly` (TTL 8 giờ — ADR-008, thu hồi phiên khi đăng xuất qua `RevokedAuthSession`), Zod validation và `withApi()` chuẩn hóa envelope `{ data }` / `{ error, code }` (`27` mã catalog B4).
- **Kiến trúc phân tầng (ADR-006):** Các phân hệ nghiệp vụ chính (`item`, `public-item`, `booking`, `condition-report`, `deposit-ledger`, `deposit-history`, `notification`, `claim-review`, `upload`) đã tách theo chuẩn `Route Handler → Service → Repository → Prisma Client`.
- **Cơ sở dữ liệu & Tính toàn vẹn (19 bảng, 7 migration):**
  - Materialized `CalendarDay` với `UNIQUE(itemId, date)` + PostgreSQL `Serializable` transaction + CHECK/trigger đảm bảo chống đặt trùng lịch tuyệt đối (`E-R1`).
  - `DepositLedger` append-only (`DEPOSIT_HELD`, `RELEASE`, `DEDUCT`, `VOID`) với trigger chặn `UPDATE`/`DELETE` và chặn vượt số dư `HOLD` (`E-R2`).
  - `AuditLog` append-only, `ConditionReportEntry` khóa snapshot checklist, `Booking.returnedAt` do DB trigger ghi một lần, `RentalVoucher` + snapshot tiền bất biến (`20261214000000`).

### 2.2 Thống kê mức độ hoàn thành 13 User Story (US-001 → US-013) theo từng Sprint

> **Ghi chú phân biệt hệ Sprint & đối chiếu GitHub Project:**
> Theo [backlog.md](../backlog.md) §2.3, dự án có 2 cách đánh số Sprint: bảng dưới chia theo **3 Sprint gắn với 3 Epic (`Epic 1 = Sprint 1`, `Epic 2 = Sprint 2`, `Epic 3 = Sprint 3`)** từ [gearloop_project_plan.md](../gearloop_project_plan.md) §2–§3 và [gearloop_user_stories.md](../../user-stories/gearloop_user_stories.md). Cột **Đối chiếu GitHub Project** chừa rõ để rà soát khớp trạng thái issue/card thực tế trên board [GearLoop Scrum Board](https://github.com/orgs/BTL-IT3180/projects/5) (do workflow `project-automation.yml` cần `PROJECT_PAT` nên board cần đối chiếu thủ công).

| Sprint (theo Epic / WBS) | Story ID | Tên User Story | MoSCoW | Số AC theo spec | Số AC đạt (theo code/test `main`) | Mức hoàn thành | Khoảng trống / Ghi chú nghiệp vụ | Đối chiếu GitHub Project (Board / Issue) |
| --- | --- | --- | :---: | ---: | ---: | :---: | --- | --- |
| **Sprint 1** (`E1`) | **US-001** | Đăng nhập & phân quyền | Must | 6 | 6 / 6 | **100%** | Đủ login, logout thu hồi JWT, khóa user `ERR-USR-011`, TTL 8h (ADR-008), RBAC 3 vai | `[Cần đối chiếu trên GitHub Project #5 — Epic E1-F1]` |
| **Sprint 1** (`E1`) | **US-002** | Đăng tin cho thuê | Must | 8 | 8 / 8 | **100%** | Đủ form, validation, tỷ lệ cọc 20–50% trên `replacementValueVnd` (Q1), nhiều khung ngày không chồng lấn | `[Cần đối chiếu trên GitHub Project #5 — Epic E1-F2]` |
| **Sprint 1** (`E1`) | **US-003** | Quản lý tin đã đăng | Should | 8 | 8 / 8 | **100%** | Sửa tin bảo toàn snapshot booking, tạm ẩn/mở lại (`ERR-USR-020`), chặn Owner mở tin `SUSPENDED` | `[Cần đối chiếu trên GitHub Project #5 — Epic E1-F3]` |
| **Sprint 1** (`E1`) | **US-004** | Tìm & xem tin cho thuê | Must | 7 | 6 / 7 (1 một phần) | **~90%** | Tìm kiếm, lọc danh mục/ngày trống, sắp xếp giá, ẩn tin vi phạm; `AC-004-04` thiếu bảng `PickupPoint` & tình trạng kê khai riêng | `[Cần đối chiếu trên GitHub Project #5 — Epic E1-F4]` |
| **Sprint 2** (`E2`) | **US-005** | Đặt thuê theo khung ngày | Must | 10 | 8 / 8 *(bỏ 1 theo Q3, thiếu 1)* | **~89%** | Đặt lịch atomic + `DEPOSIT_HELD` + chống trùng + self-booking + race; `AC-005-09` bỏ theo Q3; `AC-005-10` thiếu `PickupPoint` | `[Cần đối chiếu trên GitHub Project #5 — Epic E2-F1]` |
| **Sprint 2** (`E2`) | **US-006** | Nhận thông báo yêu cầu thuê | Must | 3 | 3 / 3 | **100%** | Phát `NTF-001`, NotificationCenter in-app, đánh dấu đã đọc, nội dung dựng động theo trạng thái hiện tại | `[Cần đối chiếu trên GitHub Project #5 — Epic E2-F2]` |
| **Sprint 2** (`E2`) | **US-007** | Duyệt / từ chối yêu cầu thuê | Must | 7 | 6 / 6 *(bỏ 1 theo Q3)* | **100%** *(phạm vi chốt)* | Duyệt `APPROVED`, từ chối `CANCELLED` + `RELEASE` (ADR-009), race handling; `AC-007-04` (`EXPIRED` 24h) bỏ theo Q3 | `[Cần đối chiếu trên GitHub Project #5 — Epic E2-F3]` |
| **Sprint 2** (`E2`) | **US-008** | Hủy lượt thuê chưa bắt đầu | Must | 7 | 7 / 7 | **100%** | Renter/Owner hủy trước `PICKED_UP`, `RELEASE` 100% cọc, cảnh báo ≤48h (Q5), voucher 10% + refund policy + strike (Q6, ADR-010) | `[Cần đối chiếu trên GitHub Project #5 — Epic E2-F4]` |
| **Sprint 2–3** (`E2`) | **US-009** | Giữ & xử lý cọc trung gian | Must | 11 | 8 / 10 *(bỏ 1 theo Q3, 2 chỉ ở tầng DB/service)* | **~85%** | HOLD, RELEASE khi hủy/từ chối, auto-RELEASE 48h, append-only, race lock; `AC-009-04` bỏ theo Q3; `AC-009-08/09` chờ API `resolve` của US-012 | `[Cần đối chiếu trên GitHub Project #5 — Epic E2-F5]` |
| **Sprint 3** (`E3`) | **US-010** | Xác nhận nhận đồ | Must | 6 | 6 / 6 *(chưa có PickupPoint)* | **~95%** | Checklist `PICKUP`, upload JPG/PNG + `capturedAt`, `ERR-USR-013/016/008`, `NTF-007`; chưa ràng buộc bảng `PickupPoint` | `[Cần đối chiếu trên GitHub Project #5 — Epic E3-F1]` |
| **Sprint 3** (`E3`) | **US-011** | Xác nhận trả đồ | Must | 6 | 6 / 6 | **100%** | Checklist `RETURN`, DB `returnedAt`, `NTF-008`, mở cửa sổ 48h nhả cọc tự động (`CLOSED` + `NTF-009`) | `[Cần đối chiếu trên GitHub Project #5 — Epic E3-F2]` |
| **Sprint 3** (`E3`) | **US-012** | Phân xử tranh chấp hư hỏng | Should | 8 | 2 / 8 *(đạt Review & Hold 48h)* | **~35%** | Đã có `/disputes`, đối chiếu 2 biên bản, `OPEN -> UNDER_REVIEW`, giữ cọc khi có claim; thiếu API mở claim & `POST /api/admin/claims/:id/resolve` (`GAP-S3-01`) | `[Cần đối chiếu trên GitHub Project #5 — Epic E3-F3]` |
| **Sprint 3** (`E3`) | **US-013** | Quản trị người dùng & tin đăng | Should | 8 | 0 / 8 *(API/UI)* · có nền DB/Auth | **~20%** | Đã có `User.isActive` (`ERR-USR-011`), `Item.SUSPENDED`, `AuditLog` append-only, `NTF-012/013`; thiếu route `/admin/users`, `/api/admin/*` (`GAP-S3-02`) | `[Cần đối chiếu trên GitHub Project #5 — Epic E3-F4]` |

- **Tổng hợp toàn cục (95 AC theo đặc tả):**
  - **3 AC** được chốt **không triển khai** trong phạm vi 6 tuần theo quyết định Q3 (`AC-005-09`, `AC-007-04`, `AC-009-04` — cơ chế `EXPIRED` 24h & `NTF-004`).
  - Trong **92 AC còn hiệu lực**: **73 AC** đã hoàn thành và kiểm thử đầy đủ qua CI (`US-001`..`US-011` + phần review của `US-012`), **4 AC** đạt phần lõi nhưng thiếu thành phần phụ thuộc (`PickupPoint` ở `AC-004-04`/`005-10`, và `DEDUCT`/`RELEASE` phân xử qua API ở `AC-009-08`/`009-09`), và **15 AC** chưa có API/UI đầu cuối (`6` AC phân xử của `US-012` và `8` AC quản trị trực tiếp của `US-013` + `1` AC chọn `PickupPoint`).
  - **10/10 User Story mức Must** đều đã chạy thông suốt vòng đời chính từ đăng nhập → đăng/tìm tin → đặt giữ cọc → duyệt/hủy → nhận/trả đồ kèm ảnh → nhả cọc tự động 48h.

---

## 3. Sprint Retrospective

### 3.1 What went well (Điểm làm tốt)

1. **Kỷ luật kiểm thử thực tế không mock DB:** 401 case Vitest (bao gồm 77 case kiểm tra trigger/CHECK/race lock PostgreSQL) và 29 case Playwright E2E chạy ổn định trên CI (`#49315019807`), bảo vệ toàn vẹn lịch thuê và sổ cọc trước mọi thay đổi.
2. **Chốt sớm các quyết định mở (Q1–Q14) và ghi nhận bằng ADR:** Việc chốt đồng bộ Q1–Q14 ngày 30/11 (`faab0db`) và ghi nhận `ADR-008`, `ADR-009`, `ADR-010` giúp loại bỏ xung đột giữa code và đặc tả (ví dụ thống nhất dùng `RELEASE` thay `VOID` khi hủy/từ chối và mô hình `RentalVoucher` + `rentalRefundPolicyVnd`).
3. **Tuân thủ kiến trúc 3 tầng (ADR-006) ở Sprint 2–3:** Các module mới (`booking`, `condition-report`, `deposit-history`, `claim-review`, `notification`) tách bạch ranh giới `Route → Service → Repository`, giúp kiểm thử chéo và rà soát sơ đồ UML/code rất nhanh.
4. **Phối hợp QA chéo theo cặp:** Pair P3 kiểm thử chéo tính năng của P2/P4, phát hiện kịp thời các điểm lệch giữa tài liệu cũ và code thực tế (như `VOID` vs `RELEASE`, 6 AC thiếu trong Phụ lục C, và trạng thái thực tế của `US-012`/`US-013`).

### 3.2 What didn't go well (Điểm chưa tốt)

1. **Dồn các story `Should` cuối kỳ (US-012 settlement & US-013 admin moderation):** Do tập trung xử lý sâu tính toàn vẹn giao dịch (`RentalVoucher`, race condition, upload ảnh handover) ở Sprint 2–3, phần API/UI hoàn tất phân xử (`resolve`) của `US-012` và màn hình/API quản trị của `US-013` bị trễ và chưa kịp ghép vào `main`.
2. **Một số tài liệu thiết kế/QA không đồng bộ kịp sau các PR lớn:** Khi `PR #237` (ADR-009/010) và các PR S2/S3 merge vào `main`, các file `test-cases.md`, `test-plan-sprint-1.md`, `diagrams/*.puml` và một số file QA vẫn giữ số liệu cũ hoặc ghi trạng thái `[Cần xác minh]`.
3. **Thiếu đồng bộ tự động với GitHub Projects v2:** Do `project-automation.yml` chưa có `PROJECT_PAT`, trạng thái card trên GitHub Project không tự cập nhật theo PR/merge, dẫn đến phải đối chiếu thủ công giữa `docs/` và board.
4. **Mô hình `PickupPoint` chưa được đưa vào schema sớm:** Dù nằm trong `E-R8` và `AC-004-04`/`AC-005-10`, việc thiếu quyết định bảng `PickupPoint` ngay từ Sprint 1 khiến tiêu chí này để ngỏ tới cuối dự án.

### 3.3 Action items (Hành động cải tiến cho giai đoạn tiếp theo)

| # | Hành động cụ thể | Người / Pod phụ trách | Thời hạn / Mốc | Tiêu chí hoàn thành |
| --- | --- | --- | --- | --- |
| 1 | Hoàn thiện endpoint tạo `DamageClaim` và `POST /api/admin/claims/:id/resolve` nối vào `deposit-ledger.service.ts` + `AuditLog` + `NTF-011` | Pod C / Pair P4 | Ngay sau nghiệm thu (nếu mở Sprint bổ sung) | Pass đủ `AC-012-02..06, 08` + test E2E phân xử |
| 2 | Triển khai API & UI quản trị `US-013` (`/admin/users`, `/api/admin/users/*`, `/api/admin/items/*`) theo Q9 (chặn `ERR-USR-024`) và Q10 (`ERR-USR-023`) | Pod A + Pod C / Pair P2 | Giai đoạn tiếp theo | Pass đủ `AC-013-01..08` + loại bỏ placeholder ở `nav-items.ts` |
| 3 | Bổ sung bảng `PickupPoint` (E-R8) bằng migration riêng nếu mở rộng tính năng giao nhận tại điểm cố định | DB OWNER (Pod B) | Khi mở phase tiếp theo | Khớp `AC-004-04`, `AC-005-10` |
| 4 | Gắn bước rà soát `docs/testing/` và `docs/architecture/diagrams/` vào PR checklist bắt buộc mỗi khi merge PR thay đổi schema/service | Pod D + Toàn nhóm | Áp dụng ngay | Không còn sai lệch giữa code, diagram và test report |
| 5 | Cấu hình `PROJECT_PAT` (nếu tiếp tục dùng org project) và đối chiếu 1:1 bảng §2.2 trên với GitHub Project #5 trước buổi bảo vệ | PO / Pod A | Trước buổi trình bày cuối | Mọi cột "Đối chiếu GitHub Project" được điền mã issue/status thực tế |

---

## 4. Đính chính có ngày 19/12/2026 (`E4-F6-T4 #299`) — Bảo toàn bản lưu `#255`

> **Nguyên tắc bảo toàn lịch sử:** Toàn bộ mục §1–§3 phía trên là bản lưu gốc của PR [#255](https://github.com/BTL-IT3180/gearloop/pull/255) (`74227ad`, đối chiếu `main` tại `15d8051`, CI Run [#49315019807](https://github.com/BTL-IT3180/gearloop/actions/runs/49315019807)) và được giữ nguyên, không chỉnh sửa ngược. Mục này chỉ bổ sung thông tin đính chính có ngày `19/12/2026` theo Issue [#299](https://github.com/BTL-IT3180/gearloop/issues/299).

### 4.1 Liên kết hai hạng mục `US-012` và `US-013` gộp sau mốc đối chiếu `15d8051`

Tại thời điểm chụp báo cáo `15d8051` (14/12/2026 21:55 UTC+7), phần hoàn thiện `US-012` và toàn bộ giao diện/API `US-013` chưa có trên `main`. Ngay sau mốc `15d8051`, hai PR sau đã được gộp vào `main` trước khi đóng tag `v1.0.0` (CI Run [#49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992) PASS), và tiếp tục được gia cố ở Sprint 4 (v2, CI Run [#50473408809](https://github.com/BTL-IT3180/gearloop/actions/runs/50473408809) tại `3506de7` PASS):

| Hạng mục trong bản lưu `#255` | Hồ sơ PR / Commit liên kết | Trạng thái triển khai (`Implemented`) | Trạng thái nghiệm thu (`Accepted / Verified`) |
| --- | --- | --- | --- |
| **US-012** (`§1.1 mục 5`, `§2.2`, `§3.2`, `§3.3 #1` — `GAP-S3-01`) | v1: PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249) (`feat(disputes): hoàn thiện US-012 (#161–164) (#249)`, SHA `b328f68`, 14/12/2026 23:50 UTC+7, tag `v1.0.0`) · v2: PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`), PR [#358](https://github.com/BTL-IT3180/gearloop/pull/358) (`#285`), PR [#359](https://github.com/BTL-IT3180/gearloop/pull/359) (`#286`) | **Đã viết mã đầy đủ** (`POST /api/claims`, `POST /api/admin/claims/[id]/resolve`, nhập số nguyên VND, khóa tương tranh, lý do Q10 ≥ 10 ký tự `ERR-USR-023`, `NTF-010/011`, `AuditLog`) | **Chưa nghiệm thu cuối v2** — đã qua kiểm thử tự động CI (`#49340117992` ở `v1.0.0`, `#50473408809` ở v2), chờ kiểm tra chéo độc lập theo vai trò tại `E4-F13` (`#325`, `#326`, `#328`) & `E4-F14` |
| **US-013** (`§1.1 mục 5`, `§2.2`, `§3.2`, `§3.3 #2` — `GAP-S3-02`) | v1: PR [#253](https://github.com/BTL-IT3180/gearloop/pull/253) (`feat(E3-F4): quản trị khóa/mở user, ẩn/bỏ ẩn tin đăng và nhật ký kiểm… (#253)`, SHA `48a6254`, 14/12/2026 22:40 UTC+7, `#165–#166`) · v2: PR [#346](https://github.com/BTL-IT3180/gearloop/pull/346) (`#280`), PR [#349](https://github.com/BTL-IT3180/gearloop/pull/349) (`#279`) | **Đã viết mã đầy đủ** (`/admin/users`, `/admin/items`, `/admin/audit-logs`, `/api/admin/{users,items,audit-logs}/*`, đồng bộ ma trận Q9 & guard HTTP 403) | **Chưa nghiệm thu cuối v2** — đã qua kiểm thử tự động CI (`#49340117992` ở `v1.0.0`, `#50473408809` ở v2), chờ kiểm tra chéo độc lập thay cho bản lưu trước `#253` tại `E4-F13` (`#326`, `#328`) & `E4-F14` |
| **PickupPoint** (`§2.2`, `§3.2 #4`, `§3.3 #3` — `GAP-S3-03`) | v2: PR [#371](https://github.com/BTL-IT3180/gearloop/pull/371) (`89afe51`) và PR [#375](https://github.com/BTL-IT3180/gearloop/pull/375) (`3562aa2`, Issue `#289`) | **Đã viết mã** (bảng, migration, seed, chọn & snapshot điểm nhận đồ công khai) | **Chưa nghiệm thu cuối v2** — đã qua CI `#50473408809`, chờ xác nhận độc lập `E4-F13` (`#323`, `#324`, `#328`) |

### 4.2 Đối chiếu 13 dòng lịch sử (§2.2) với Project số 2 và làm rõ 95 vs 94 AC

- **13 dòng thiếu thông tin (`US-001` → `US-013` ở §2.2):** Cột cuối bản lưu `#255` từng ghi nhầm số bảng (`GitHub Project #5`) và để trống mã issue. Kết quả đối chiếu đầy đủ cả 13 dòng theo WBS, danh sách Issue GitHub v1/v2, PR đã gộp và ghi rõ phần cần đối chiếu trực tiếp trên **GitHub Project số 2** (do Projects v2 không mở qua API công khai không xác thực) nằm tại [`../e4-f6-t4-traceability-reconciliation.md`](../e4-f6-t4-traceability-reconciliation.md#12-kết-quả-đối-chiếu-13-dòng-thiếu-thông-tin-trong-hồ-sơ-lịch-sử-với-github-project-số-2).
- **Làm rõ 95 vs 94 AC (`AC-007-04`):** Bản lưu `#255` ở §2.2 từng trừ 3 AC liên quan Q3 (`AC-005-09`, `AC-007-04`, `AC-009-04`) để ra mẫu số `92`, trong khi R3 ghi nhận **94 AC còn hiệu lực** (chỉ trừ **`AC-007-04`** ứng với task `E2-F3-T3` `#126` bị Q3 rút). Mã `AC-007-04` được giữ nguyên không xóa; bảng đối chiếu từng mã giữa **95 ↔ 94** (kèm ghi chú về `AC-005-09`, `AC-009-04`) nằm tại [`../e4-f6-t4-traceability-reconciliation.md`](../e4-f6-t4-traceability-reconciliation.md#2-làm-rõ-95-ac-vs-94-ac-r3-giữ-mã-ac-007-04-và-đối-chiếu-từng-mã-trước-khi-sửa-mẫu-số).
