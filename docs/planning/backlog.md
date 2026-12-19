# GearLoop — Backlog & điều phối kế hoạch

Mục đích: Điểm vào cho việc điều phối: phân biệt hai hệ thống kế hoạch đang tồn tại, ghi lại các mốc/gate, các quyết định còn mở (Q1–Q14) và bằng chứng triển khai quan sát được trong repo.
Nguồn: `docs/planning/gearloop_project_plan.md` §2/§3/§6/§7.2, `docs/planning/sprints/{ROADMAP,sprint-1,e0-f1-t3-schema-integrity,owner-renter-rename}.md`, kết quả `git log`, cây `prisma/migrations`, `package.json`, `.github/workflows/ci.yml`, `.github/workflows/project-automation.yml`, `docs/testing/test-cases.md`.

## 1. Mục đích và cách cập nhật

- Tài liệu này là **điểm vào điều phối**, không phải nguồn phạm vi. Phạm vi sprint hiện hành nằm ở `docs/planning/sprints/sprint-1.md` (và các sprint sau do PO cập nhật); danh mục task chi tiết nằm ở `docs/planning/gearloop_project_plan.md` §3.
- Cập nhật khi: (a) một sprint đóng/mở và phạm vi sprint được chốt; (b) một quyết định Q1–Q14 được chốt (ghi ngày + quyết định, không xoá fallback); (c) một mốc/gate §6 đạt hoặc đổi ngày; (d) có commit/PR đáng kể làm thay đổi bằng chứng triển khai ở §6.
- Bảng bằng chứng (§6) chỉ ghi **điều quan sát được** (commit hash + tệp/hành vi hiện có). Tài liệu này **không** phán trạng thái task GL-xxx hay E0-Fx-Ty — trạng thái task thuộc về nguồn kế hoạch tương ứng và board.

## 2. Hai hệ thống kế hoạch đang tồn tại (phải phân biệt rõ)

Repo hiện có **hai hệ kế hoạch khác nhau** cùng dùng nhãn S1/S2/S3 nhưng mang nghĩa khác nhau. Hai hệ **khác lịch và khác team**; tài liệu này **không tự hòa giải** — ghi nhận để PO/người phụ trách chốt.

### 2.1 Hệ sprint-level hiện hành (vận hành sprint)

- Nguồn: [`ROADMAP.md`](./sprints/ROADMAP.md) (lộ trình + cơ chế board) và [`sprint-1.md`](./sprints/sprint-1.md) (phạm vi S1).
- Quy mô: **6 sprint × 1 tuần**, 27/10–7/12/2026, team 8 người chia **4 pod A–D** (A=2, B=3, C=2, D=1 người).
- Chủ đề từng sprint: S1 walking skeleton (URL live ngày 3) · S2 core loop (booking + sổ cọc) · S3 sad paths + Beta (claim, chặn ngày, huỷ) · S4 fix the beta · S5 harden & docs (seed, test case trắng/đen hộp) · S6 freeze & demo.
- Phạm vi S1 trong `sprint-1.md`: GL-101…GL-109 (auth/RBAC, admin user, schema v1, category/checklist, item CRUD, CalendarDay, CI/deploy, seed) + nhịp ngày và exit gate.
- Cơ chế điều phối theo `ROADMAP.md`:
  - **Board** GitHub Projects org (`https://github.com/orgs/BTL-IT3180/projects/5`), field Status 6 cột: `Product Backlog → Ready for Sprint → To Do → In Progress → In Review/QA → Done`; kèm Area pod (4), Priority (4), Estimate (Fibonacci 1/2/3/5/8/13), Sprint (iteration 7 ngày); 8 view (4 view chuẩn + 4 view pod).
  - **Labels** 2 trục: Loại (`type:epic`/`type:story`/`type:chore`/`bug`/`documentation`) và Pod (`area:auth-ci`/`area:domain-schema`/`area:transaction-admin`/`area:qa-docs`); nhãn trạng thái `blocked`.
  - **Milestones** repo `Sprint 1…6` (due 2/11 → 7/12, cách nhau 7 ngày) + iteration trên board; **automation** `.github/workflows/project-automation.yml` (issue→Backlog, PR→In Review/QA, merge→Done) — hiện **ngủ**, cần secret `PROJECT_PAT` (GITHUB_TOKEN không ghi được Projects v2).
  - Quyết định vận hành (26/10): **không chia issue Epic→Story→Task**; sprint-1.md là nguồn sự thật duy nhất về phạm vi; Issues tab để trống, chỉ mở issue khi có bug thật.

### 2.2 Hệ task-level WBS (danh mục task)

- Nguồn: [`gearloop_project_plan.md`](./gearloop_project_plan.md) §2 (cấu trúc WBS) và §3 (bảng Agile Project Plan đầy đủ), kèm §5 (CPM/đường găng), §6 (gate), §7 (giả định + Q1–Q14).
- Quy mô: **4 Epic · 22 Feature · 98 task (≤ 2 ngày) · 217 SP**; mã WBS `E<epic>-F<feature>-T<n>`. Task bóc từ AC + BR của từng story trong specs.
- Sprint theo kế hoạch: **3 sprint + Sprint 0** — Sprint 0 = tuần 1 (nền tảng, gate G0 03/11) · S1 = tuần 2–3 (US-001→004) · S2 = tuần 4–5 (US-005→009) · S3 = tuần 6 (US-010→013 + freeze/rehearsal/demo). Lịch 28/10 → 08/12/2026.
- Team theo kế hoạch: **4 cặp cố định P1–P4** (P1 Đức+Dũng · P2 Bảo+Hoàng · P3 Hiếu+Quốc Anh · P4 Đạt+Trung Anh — chốt 13/11/2026). Danh sách cặp giữ tại đây là canonical; `gearloop_project_plan.md` §1.3 trỏ sang. E0-F4: P3 thực hiện, pod D review `docs/` + `tests/`, pod B review `src/db/`.
- Kế hoạch còn mang nhãn giả định `[ASSUMPTION]` (capacity ~40 SP/tuần, 1 SP ≈ 0,5 ngày công cặp) và lịch điều chỉnh có chủ đích cho chuỗi phụ thuộc US-005→007→010→011→012 — cần chốt tại review.

### 2.3 Bảng so sánh và các điểm xung đột (không tự hòa giải)

| Khía cạnh | Hệ sprint-level (`ROADMAP.md` + `sprint-1.md`) | Hệ task-level (`gearloop_project_plan.md` §2/§3) |
| --- | --- | --- |
| Đơn vị | Story (GL-10x) | Task WBS (E-F-T) |
| Số sprint | 6 sprint × 1 tuần | 3 sprint + Sprint 0 |
| Lịch | 27/10 – 7/12/2026 | 28/10 – 08/12/2026 |
| Nhịp team | 4 pod A–D (2/3/2/1 người) | 4 cặp cố định P1–P4 |
| Đơn vị ước lượng | Estimate Fibonacci (board) | SP theo cặp (1 SP ≈ 0,5 ngày công) |
| Vai trò hiện hành | **Hiện hành cho vận hành sprint**, là nguồn sự thật phạm vi S1 | Nguồn đúng cho **danh mục task/AC-BR** |

Xung đột ghi nhận (cần PO/người phụ trách chốt, **không** tự hòa giải):

1. **Cùng nhãn "S1/S2/S3" khác nghĩa**: ROADMAP S1 = walking skeleton còn kế hoạch S1 = US-001→004 *sau* Sprint 0; ROADMAP S2 = core loop (booking) còn kế hoạch S2 = US-005→009. Dễ nhầm khi trích dẫn "S2".
2. **Khác số sprint và độ dài** (6 × 1 tuần so với 3 + Sprint 0 gồm sprint 2 tuần).
3. **Khác ngày** bắt đầu (27/10 vs 28/10) và kết thúc (7/12 vs 8/12).
4. **Khác cách chia team** (pod A–D theo miền vs cặp P1–P4 theo feature).
5. **Mức sprint của kế hoạch WBS coi như SUPERSEDED**: theo quyết định vận hành 26/10, phạm vi sprint hiện do `sprint-1.md`/ROADMAP quyết định, nên **phần chia sprint của kế hoạch là SUPERSEDED ở mức sprint**; **phần task-level (98 task, mã E-F-T, ánh xạ AC/BR, Q1–Q14, đường găng) vẫn là nguồn đúng** và chưa bị thay thế.

## 3. Hồ sơ công việc (work record) trong `docs/planning/sprints/`

Hai tài liệu dưới đây là **hồ sơ lượt việc** (nhật ký thay đổi + kiểm thử), không phải sprint plan:

- [`e0-f1-t3-schema-integrity.md`](./sprints/e0-f1-t3-schema-integrity.md) — các lượt xử lý ràng buộc DB cho lịch/booking/sổ cọc/audit/tier/checklist (E0-F1-T3) và follow-up.
- [`owner-renter-rename.md`](./sprints/owner-renter-rename.md) — đồng bộ tên role Owner/Renter trong schema và migration đầu.

## 4. Mốc & Gate (từ kế hoạch §6)

| Mốc | Ngày | Phạm vi hoàn thành |
| --- | --- | --- |
| MR — Mid-review nội bộ | 07/11 | Chốt ưu tiên + chốt sớm Q1, Q8, Q11, Q12 |
| G0 — Gate nền tảng | 03/11 | E0 hoàn tất: repo, CI, auth khung, UI primitives, dữ liệu mẫu, quy ước |
| S1 Review + demo nội bộ | 17/11 | US-001→004 đạt AC (kèm US-005 đã khởi động) |
| S2 Review + demo nội bộ | 01/12 | US-005→009 đạt AC + US-010 khởi động |
| S3 Review | 04/12 | US-010→013 đạt AC (không còn hạng mục Must dở) |
| Code freeze | 05/12 | Khóa nhánh, không thêm tính năng; chỉ sửa lỗi P0/P1 |
| Rehearsal (tổng duyệt) | 07/12 | Kịch bản demo + phân vai + video dự phòng |
| Demo cuối + nộp báo cáo | 08/12 | Nghiệm thu mốc dự án; nộp báo cáo + retrospective |

Điều kiện đạt (DoD) từng mốc xem `docs/planning/gearloop_project_plan.md` §6.

## 5. Quyết định còn mở (Q1–Q14)

Từ kế hoạch §7.2 (Q1–Q12 lấy từ Phụ lục D của specs; Q13–Q14 từ câu hỏi mở trong user stories). Cột "Hạn chốt" và "Fallback" giữ nguyên theo kế hoạch; không hạng mục nào gắn [ĐỀ XUẤT] được coi là acceptance contract cuối cho tới khi nhóm chốt.

| ID | Quyết định cần chốt | Task bị ảnh hưởng | Hạn chốt | Fallback nếu chưa chốt |
| --- | --- | --- | --- | --- |
| Q1 | Cơ sở tính % cọc (giá trị kê khai hay tổng tiền thuê) | E1-F2-T1, E2-F1-T3, E2-F5-T1, E2-F5-T3 | 04/11 | Tham số hoá; mặc định % giá trị kê khai (đề xuất) — **đã chốt 30/11/2026: tính theo % `replacementValueVnd`, dải 20%–50% (trần `deposit_cap_percent`), giá thuê > 0; mở khóa `ERR-USR-006`, `ERR-USR-014`** |
| Q2 | Tập trạng thái chặn trùng lịch | E1-F4-T2, E2-F1-T2 | 12/11 | REQUESTED + CONFIRMED + PICKED_UP (BR-005-01) — **đã chốt 30/11/2026: lịch chiếm (`CalendarDay.kind = BOOKED`) xuyên suốt `DEPOSIT_HELD → APPROVED → PICKED_UP → RETURN_PENDING`, giải phóng về `FREE` khi bị từ chối/hủy (`CANCELLED`)** |
| Q3 | Hết hạn 24h chờ duyệt → EXPIRED có vào state machine? | E2-F3-T3 | 18/11 | Bật sau feature-flag; chưa chốt thì không demo — **đã chốt 30/11/2026: KHÔNG triển khai `EXPIRED` trong phạm vi 6 tuần; giữ pending `ERR-USR-015`, không phát `NTF-004`** |
| Q4 | Cửa sổ mở khiếu nại (48h) và mốc auto-RELEASE | E2-F5-T4, E2-F5-T6, E3-F2-T2, E3-F3-T4 | 18/11 | Giữ E-R4 (48h từ lúc trả đồ); cửa sổ claim chưa chốt → ghi nhận mọi khiếu nại kèm cảnh báo — **đã chốt 30/11/2026: 48h từ `Booking.returnedAt` (`claim_window_hours`) vừa là hạn auto-RELEASE vừa là hạn cuối mở khiếu nại; mở khóa `ERR-USR-012`** |
| Q5 | Chính sách huỷ muộn của Renter (mốc 48h) | E2-F4-T2 | 24/11 | Hoàn 100% cọc; tiền thuê theo bậc thang (đề xuất) — **đã chốt 30/11/2026: hủy trước `PICKED_UP` hoàn 100% cọc HOLD (mô phỏng, không PSP); hủy ≤48h chỉ hiện cảnh báo ở UI, giữ pending `ERR-USR-021`** |
| Q6 | Phạt Owner huỷ 10%/30% (ngoài E-R5) | E2-F4-T3 | 25/11 | Chỉ strike + voucher (E-R5); không thu tiền — **đã chốt 30/11/2026: không thu phạt tiền mặt 10%/30% (không PSP); hoàn cọc + ghi `AuditLog` strike** |
| Q7 | Ảnh/checklist bắt buộc, số ảnh tối đa, định dạng, dấu thời gian | E1-F2-T3, E3-F1-T1, E3-F1-T2, E3-F2-T1 | 08/11 (item) · 18/11 (bàn giao) | ≥1 ảnh, ≤10 ảnh, JPG/PNG; checklist mẫu theo danh mục (đề xuất) — **đã chốt 30/11/2026: giữ theo đề xuất (≥1 ảnh, ≤10 ảnh, URL ảnh hợp lệ; checklist theo danh mục)** |
| Q8 | Nội dung khách chưa đăng nhập được xem + trường tối thiểu của thông báo | E1-F4-T1, E2-F2-T1, E2-F2-T2 | 04/11 | Cho xem công khai; NTF hiển thị tối thiểu tên/giá/cọc (đề xuất) — **đã chốt 30/11/2026: khách chưa đăng nhập xem được tin `ACTIVE`; triển khai thông báo in-app MVP (`Notification`, đánh dấu đã đọc, nội dung dựng theo trạng thái hiện tại, không email)** |
| Q9 | Ẩn tin Admin ẩn + xử lý khóa user còn booking | E1-F4-T4, E3-F4-T1, E3-F4-T2 | 01/12 | Chặn; phương án A (đề xuất) — **đã chốt 30/11/2026: Owner không được tự bỏ ẩn tin bị Admin `SUSPENDED`; phương án A chặn khóa user khi còn booking đang chạy (`DEPOSIT_HELD`/`APPROVED`/`PICKED_UP`/`RETURN_PENDING`); mở khóa `ERR-USR-024`** |
| Q10 | Lý do bắt buộc ghi vết + mã lỗi ERR-USR-023/024 + SLA hàng đợi | E3-F3-T1, E3-F3-T2, E3-F4-T3 | 27/11 | Bắt buộc lý do (≥10 ký tự) + mã đề xuất — **đã chốt 30/11/2026: bắt buộc lý do ≥10 ký tự (sau trim) cho thao tác phân xử/quản trị; mở khóa `ERR-USR-023`, không làm SLA hàng đợi** |
| Q11 | Validation bổ sung (self-booking, thời điểm snapshot, ngày bắt đầu = hôm nay) | E1-F2-T2, E1-F3-T1, E2-F1-T1, E2-F1-T4 | 06/11 | Chặn self-booking; snapshot tại REQUESTED; ngày bắt đầu = hôm nay hợp lệ (đề xuất) — **đã chốt 30/11/2026: chặn tự đặt thuê (mở khóa `ERR-USR-022`), snapshot giá/cọc lúc tạo booking, ngày bắt đầu ≥ hôm nay hợp lệ, khung ngày rảnh không chồng nhau** |
| Q12 | Thời lượng phiên đăng nhập | E1-F1-T1, E1-F1-T4 | 04/11 | Cấu hình timeout (đề xuất 8h); khóa user → huỷ hiệu lực phiên — **đã chốt 13/11/2026: phiên 8 giờ (ADR-008); chốt 30/11/2026: tài khoản bị khóa trả `ERR-USR-011` khi đăng nhập đúng mật khẩu (PR #213) và mất hiệu lực phiên do Auth.js kiểm tra lại `isActive` từ DB; thu hồi JWT khi đăng xuất theo PR #212** |
| Q13 | US-012 Should → Must? | — (ưu tiên E3-F3) | 01/11 | Đề xuất nâng Must (đường găng) — **đã chốt 30/11/2026: giữ ưu tiên đường găng cho demo phân xử (`ERR-USR-019` khi award vượt cọc)** |
| Q14 | Chat/thương lượng giá có làm không? | — | 01/11 | Giữ Won't cho 6 tuần — **đã chốt 30/11/2026: giữ Won't cho 6 tuần** |
| Q15 | US-016: Renter chọn 0 hoặc 1 voucher thay cho tự áp dụng (ADR-010); giữ không hết hạn | E4-F10-T2, E4-F10-T3 (#315, #316) | 19/12 | Giữ tự áp dụng như ADR-010 — **đề xuất ở #314, chờ duyệt** ([hợp đồng](./e4-f10-t1-voucher-wallet-contract.md)) |
| Q16 | US-017: Thống kê mức độ sử dụng đồ cho Owner (`BOOKED / (BOOKED + FREE)`, ≤ 90 ngày quá khứ, ≤ 50 món/trang, không migration) | E4-F11-T2, E4-F11-T3 (#318, #319) | 19/12 | Giữ US-017 là đề xuất ngoài v2 — **đề xuất ở #317, chờ duyệt** ([hợp đồng](./e4-f11-t1-usage-analytics-contract.md)) |
| Q17 | US-015: Mở lại đánh giá hai chiều sau quyết toán (`CLOSED`/`RESOLVED`), đổi `Review` sang `UNIQUE (bookingId, authorId)` + `targetId` + `CHECK (rating BETWEEN 1 AND 5)`, hiển thị điểm trung bình/số lượt ẩn danh trên hồ sơ | E4-F9-T2, E4-F9-T3 (#312, #313) | 19/12 | Giữ đánh giá hai chiều ngoài phạm vi MVP — **đề xuất ở #311, chưa phê duyệt** ([hợp đồng](./e4-f9-t1-mutual-review-contract.md)) |
| Q18 | US-018: Xuất `AuditLog` đã lọc ra tệp CSV từng đợt theo mốc chốt, chỉ 7 cột whitelist (loại PII/`detail` thô), chống CSV formula injection, không migration | E4-F12-T2, E4-F12-T3 (#321, #322) | 20/12 | Giữ US-018 là đề xuất ngoài v2 — **đề xuất ở #320, chờ duyệt** ([hợp đồng](./e4-f12-t1-audit-csv-export-contract.md)) |
| Q19 | US-014: Ngoại lệ hẹp đối với quyết định loại watchlist (tuân thủ E-R6 opt-in, không giữ ngày/ưu đãi), thêm `SavedSearchAlert` + `SavedSearchAlertDelivery` và mã `NTF-014` vào `Notification_code_valid_check` | E4-F8-T2, E4-F8-T3 (#309, #310) | 19/12 | Giữ US-014 ngoài phạm vi v2; không thêm bảng cảnh báo và không sửa `Notification_code_valid_check` — **đề xuất ở #308, chưa phê duyệt** ([hợp đồng](./e4-f8-t1-saved-search-alert-contract.md)) |

Các quyết định này cũng được trỏ tới từ registry ở `docs/requirements/business-rules.md` (mục tham số chính sách + con trỏ quyết định mở).

**Liên kết E4-F8 (US-014, đề xuất P1 — chưa phê duyệt):** feature #264 · Contract #308 (`E4-F8-T1`) → DB/API & dedup #309 (`E4-F8-T2`) → nút `Save alert`/`Unsubscribe` & E2E #310 (`E4-F8-T3`). Chỉ chuyển #309 sang In progress khi toàn bộ issue P0 đã đóng, kiểm thử tìm kiếm/thông báo đạt, và PR Contract của #308 được duyệt đủ các dòng ở §8 của [hợp đồng](./e4-f8-t1-saved-search-alert-contract.md) (bao gồm DB Owner).

**Liên kết E4-F9 (US-015, đề xuất — chưa phê duyệt):** feature #265 · Contract #311 (`E4-F9-T1`) → DB/API #312 (`E4-F9-T2`) → giao diện & E2E #313 (`E4-F9-T3`). Phụ thuộc `US-011` (trả đồ) và `US-012` (giải quyết tranh chấp). Chỉ chuyển #312 sang In progress khi PR Contract của #311 được duyệt đủ các dòng ở §10 của [hợp đồng](./e4-f9-t1-mutual-review-contract.md).

**Liên kết E4-F10 (US-016, đề xuất):** feature #266 · Contract #314 → API #315 → giao diện #316. Chỉ chuyển #315 sang In progress khi PR Contract của #314 được duyệt đủ các dòng ở §10 của [hợp đồng](./e4-f10-t1-voucher-wallet-contract.md).

**Liên kết E4-F11 (US-017, đề xuất):** feature #267 · Contract #317 → API #318 → giao diện #319. Chỉ bắt đầu lập trình #318 khi PR Contract của #317 được duyệt đủ các dòng ở §6 của [hợp đồng](./e4-f11-t1-usage-analytics-contract.md).

**Liên kết E4-F12 (US-018, đề xuất — chưa phê duyệt):** feature #268 · Contract #320 → streaming API #321 → nút Export & E2E #322. Chỉ bắt đầu lập trình #321 khi PR Contract của #320 được duyệt đủ các dòng ở §6 của [hợp đồng](./e4-f12-t1-audit-csv-export-contract.md).

## 6. Bằng chứng triển khai trong repo

Chỉ liệt kê bằng chứng **quan sát được** (git log rút gọn, tệp và cấu hình hiện có). Không suy ra trạng thái task GL-xxx hay E0-Fx-Ty từ các dòng dưới đây.

| Hạng mục | Commit (git log) | Ghi chú (quan sát được) |
| --- | --- | --- |
| Schema + migrations | `ec69e7a` (scaffold Next.js + TS app, CI, Docker) · `0eda0ca` (schema nền 16-model + seed + smoke tests, GL-104/107/109) · `470696f` (#185 enforce booking and deposit integrity, E0-F1-T3) · `6350a14` (#196 owner/renter naming) | `prisma/schema.prisma` hiện có **20 models** (mốc `v1.0.0`: **19 models**); `prisma/migrations/` hiện có **9 migration** (mốc `v1.0.0`: **7 migration**; gồm 3 migration nền `20261101...` và 6 migration bổ sung tới `20261218000000_condition_report_append_only`) |
| Script seed | `0eda0ca` · `04f3aa3` (#184 reproducible local development setup) | `package.json` có `db:seed` → `tsx src/db/seed.ts`; tệp `src/db/seed.ts` tồn tại |
| CI | `ec69e7a` · `07e90bc` (#186 permissions/concurrency/timeout cho workflow verify) | `.github/workflows/ci.yml`: 3 job `unit` (PostgreSQL 16, migrate deploy + seed + test), `e2e` (Playwright Chromium), `verify` (gate khi cả hai pass) |
| Error catalog / validation / envelope | `ae599d0` (#193 standardize error catalog, validation and API responses, #64) | `src/lib/error-catalog.ts`, `src/lib/validation/`, `src/server/errors.ts`, `src/server/api/withApi.ts`, `src/server/middleware/requireRole.ts` |
| Bộ test | `5262325` (#194 khung Vitest + Playwright + smoke test) · `ae599d0` (api-contract) · `470696f` (schema-integrity) · `0eda0ca` (smoke ban đầu) | 5 tệp test hiện có; số case theo file: 31 / 62 / 5 / 5 (Vitest) + 1 (Playwright) — chi tiết ở `docs/testing/test-cases.md` |
| Docs ADR | `7aebf29` (mirror template MedBook — VN docs, ADR 001–007, sprint plan, AGENTS.md) | `docs/architecture/adrs/001..007` + `README.md` hiện có; ADR được đồng bộ thêm trong `470696f` theo `e0-f1-t3-schema-integrity.md` |
| Rename Owner/Renter | `6350a14` (#196) | Hồ sơ lượt việc: `docs/planning/sprints/owner-renter-rename.md` |
| Hạ tầng board sprint-level | `aaf5af8` (operating manual + epic template + dependabot + label taxonomy) · `a2c5ef2` (board automation workflow + estimate field + working agreement) · `5a90e72` (permissions issue/PR write) · `a5c76a3` (sprint-1.md là nguồn sự thật, board để trống) | `.github/workflows/project-automation.yml` tồn tại; theo `ROADMAP.md` automation đang ngủ, cần secret `PROJECT_PAT` |
