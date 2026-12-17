# GearLoop #275 (`E4-F1-T5`) · Bằng chứng kiểm tra lịch sử PR v1

- **Mốc truy vấn:** `2026-12-17T04:43:13Z` (**17/12/2026 11:43:13 UTC+7**) từ GitHub REST API công khai của `BTL-IT3180/gearloop`.
- **Issue liên quan:** [#275](https://github.com/BTL-IT3180/gearloop/issues/275) (`E4-F1-T5 · Kiểm tra lịch sử PR và áp dụng quy trình rà soát mã`).
- **Phạm vi:** Toàn bộ **80 PR công khai** tính đến mốc `v1.0.0` (`b328f68`).

---

## 1. Tổng số PR theo từng nhánh đích (`base.ref`)

Khi báo cáo tỷ lệ phê duyệt hoặc tỷ lệ gộp, mẫu số được tách riêng theo từng nhánh đích, không trộn PR hướng tới nhánh phụ vào mẫu số của `main`:

| Nhánh đích (`base.ref`) | Tổng PR (mẫu số) | Đã gộp (`merged`) | Đóng không gộp (`closed`) | Đang mở (`open`) | PR thành viên (đã gộp / tổng) | Ghi chú |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `main` | **78** | **42** | 36 | 0 | **42 / 50** | 36 PR đóng gồm 28 PR `dependabot[bot]` và 8 PR thành viên (`#187`, `#195`, `#198`, `#201`, `#220`, `#222`, `#224`, `#234`). |
| `codex/161-admin-claim-settlement` | **1** | **1** | 0 | 0 | **1 / 1** | PR `#235` (gộp giữa hai nhánh phụ, 0 review). |
| `codex/134-deposit-ledger` | **1** | **0** | 1 | 0 | **0 / 1** | PR `#223` (đóng không gộp sau khi tích hợp qua `#230`). |
| **Tổng toàn repo** | **80** | **43** | **37** | **0** | **43 / 52** | Chỉ có **42 PR** đã gộp trực tiếp vào `main`. |

---

## 2. Bằng chứng riêng cho PR `#235`

- **PR:** [#235 — `fix(disputes): chặn phân xử trùng và kiểm tra quyền Admin (#162)`](https://github.com/BTL-IT3180/gearloop/pull/235)
- **Tác giả:** `trunganhpham19`
- **Nhánh nguồn → Nhánh đích:** `codex/162-claim-resolution-race` → **`codex/161-admin-claim-settlement`** *(không hướng tới `main`)*
- **Quy mô:** `+103 / -7` (5 tệp)
- **Trình tự thời gian & phê duyệt:**
  1. **Tạo PR:** `2026-12-10T16:59:26Z` (`10/12/2026 23:59:26 UTC+7`).
  2. **Lượt review / bình luận:** **0 review**, **0 comment**.
  3. **Gộp PR:** `2026-12-13T12:13:21Z` (`13/12/2026 19:13:21 UTC+7`) bởi `tt-dat`, `merge_commit_sha`: `31e8660fb5dac231fc33b392155faaea113e9a75`.
  4. **Số phận nhánh đích `codex/161-admin-claim-settlement`:** PR [#234](https://github.com/BTL-IT3180/gearloop/pull/234) (`codex/161-admin-claim-settlement` → `main`) trước đó nhận `Request changes` từ `tt-dat` lúc `2026-12-10T14:20:48Z` ([comment](https://github.com/BTL-IT3180/gearloop/pull/234#issuecomment-7589028370)) và bị **đóng không gộp** lúc `2026-12-13T12:14:21Z` (60 giây sau khi gộp `#235`). Nội dung US-012 (`#161–164`) về sau được đưa vào `main` qua PR mới [#249](https://github.com/BTL-IT3180/gearloop/pull/249) (`feat/161-claim-settlement` → `main`, tạo `2026-12-14T13:51:01Z`, gộp `2026-12-14T16:51:00Z`, SHA `b328f68c13f1e7329584894eac14306649b0fc74`).
- **Kết luận riêng cho `#235`:** Đúng như R2 ghi nhận, `#235` được gộp khi chưa có review (`0 / 1` PR hướng tới `codex/161-admin-claim-settlement`), nhưng đây là lần gộp vào nhánh phụ và nhánh đích đó không được gộp vào `main`. Tỷ lệ này không thuộc mẫu số **42 PR đã gộp vào `main`**.

---

## 3. Bằng chứng riêng cho PR `#230` và các PR nguồn

- **PR:** [#230 — `Feat/s2 marketplace UI`](https://github.com/BTL-IT3180/gearloop/pull/230)
- **Tác giả:** `QuocAnh-Nguyen`
- **Nhánh nguồn → Nhánh đích:** `feat/s2-marketplace-ui` → **`main`**
- **Quy mô:** `+6245 / -1650` (90 tệp)
- **Trình tự thời gian & phê duyệt:**
  1. **Tạo PR:** `2026-12-07T10:47:59Z` (`07/12/2026 17:47:59 UTC+7`).
  2. **Phê duyệt độc lập:** `dungbim49` chọn **APPROVED** lúc `2026-12-07T14:48:07Z` (`07/12/2026 21:48:07 UTC+7`) trên commit `a440d42bb23db292d32a958f66fa4359481f3675` ([review #6223396361](https://github.com/BTL-IT3180/gearloop/pull/230#pullrequestreview-6223396361)), ghi nhận đã rà soát danh sách file và CI `verify` xanh.
  3. **Gộp vào `main` (Squash merge):** `2026-12-07T14:48:12Z` (`07/12/2026 21:48:12 UTC+7`) bởi `dungbim49`, `merge_commit_sha`: `dc77e6cb0e19f0a86b343bd6432dace073cd5709`.
- **Kết quả xử lý các PR nguồn liên quan (đều đóng không gộp ngay sau khi `#230` gộp vào `main`):**

| PR nguồn | Tác giả | Nhánh nguồn → Nhánh đích | Thời điểm tạo (UTC) | Thời điểm đóng (UTC) | Kết quả & Bằng chứng bình luận |
| --- | --- | --- | --- | --- | --- |
| [#220](https://github.com/BTL-IT3180/gearloop/pull/220) | `Smo1brainer` | `feat/E1-F3-Quan-ly-tin-da-dang` → `main` | `2026-11-30T11:12:02Z` | `2026-12-07T14:48:24Z` | Đóng không gộp (`dungbim49` xác nhận đã hợp nhất qua `#230`, [comment](https://github.com/BTL-IT3180/gearloop/pull/220#issuecomment-7485741818)). |
| [#222](https://github.com/BTL-IT3180/gearloop/pull/222) | `trunganhpham19` | `codex/134-deposit-ledger` → `main` | `2026-11-30T12:57:47Z` | `2026-12-07T14:48:27Z` | Đóng không gộp (`dungbim49` xác nhận đã hợp nhất qua `#230`, [comment](https://github.com/BTL-IT3180/gearloop/pull/222#issuecomment-7485743259)). |
| [#223](https://github.com/BTL-IT3180/gearloop/pull/223) | `trunganhpham19` | `codex/135-deposit-history` → `codex/134-deposit-ledger` | `2026-11-30T13:00:44Z` | `2026-12-07T14:48:30Z` | Đóng không gộp (`dungbim49` xác nhận đã hợp nhất qua `#230`, [comment](https://github.com/BTL-IT3180/gearloop/pull/223#issuecomment-7485744682)). |
| [#224](https://github.com/BTL-IT3180/gearloop/pull/224) | `trunganhpham19` | `codex/84-session-expiry` → `main` | `2026-11-30T13:08:07Z` | `2026-12-07T14:48:33Z` | Đóng không gộp (`dungbim49` xác nhận đã hợp nhất qua `#230`, [comment](https://github.com/BTL-IT3180/gearloop/pull/224#issuecomment-7485746161)). |

- **Kết luận riêng cho `#230` (không gộp với `#235`):** `#230` **có lượt phê duyệt** từ thành viên khác tác giả (`dungbim49`) trước khi gộp vào `main`, nên không phải gộp thiếu review. Điểm cần khắc phục ở `#230` là kích thước quá lớn (`+6245/-1650`, 90 tệp) và gom công việc của nhiều tác giả vào một lần Squash merge — đã được đưa vào ràng buộc bắt buộc trong [.github/PULL_REQUEST_TEMPLATE.md](../../.github/PULL_REQUEST_TEMPLATE.md) và [docs/guides/development-workflow.md](../guides/development-workflow.md).
