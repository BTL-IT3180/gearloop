# GearLoop #302 (`E4-F7-T1`) · Đối chiếu liên kết Git theo SHA cuối

- **Issue liên quan:** [#302](https://github.com/BTL-IT3180/gearloop/issues/302) · Cặp P1 (`@Duc140610`, `@dungbim49`) · Người phụ trách: Đức (`@Duc140610`).
- **SHA cuối v1:** `b328f68c13f1e7329584894eac14306649b0fc74` (tag `v1.0.0`, PR [#249](https://github.com/BTL-IT3180/gearloop/pull/249), 14/12/2026 23:50 UTC+7).
- **SHA đối chiếu v2 (tạm thời):** `1c0ec69` (`main` ngày 18/12/2026, PR [#360](https://github.com/BTL-IT3180/gearloop/pull/360)). Bản v2 chưa đóng băng mã (#332). Khi #332 chốt SHA cuối, chạy lại script ở mục 2 với SHA đó và cập nhật mục 3, mục 6.
- **Phạm vi so sánh:** v1 = 59 commit tới được từ `v1.0.0`. v2 = `git log v1.0.0..<SHA v2>` trên `main`, tức chỉ các commit sau `v1.0.0`, không tính lại commit v1. Lịch sử `main` thẳng (squash merge, `git rev-list --merges` = 0), nên mỗi PR đã gộp ứng với đúng một commit.

## 1. Cách đếm

| Chỉ số | Định nghĩa dùng để đếm |
| --- | --- |
| Commit liên kết PR | Commit trên `main` là `mergeCommit` của một PR đã gộp (GitHub API), không dựa vào chữ `(#N)` trong tiêu đề. |
| Liên kết trực tiếp tới issue | Commit message (tiêu đề và thân) có `#N` mà `N` là **issue**, không phải số PR. Cột "Issue (PR)" ghi thêm issue nhắc trong mô tả PR hoặc `closingIssuesReferences`, chỉ để tham khảo. |
| Tên nhánh dạng số | Nhánh nguồn khớp `<loại>/<số>-…` với `<loại>` ∈ `feat, fix, docs, chore, test, ci, refactor` (quy ước `docs/guides/development-workflow.md`). |
| PR quá lớn | `additions + deletions` > 300 dòng (ngưỡng `docs/guides/development-workflow.md:44`). |

Mẫu số của ba chỉ số sau là số commit có PR (42 ở v1, 18 ở v2).

## 2. Cách đếm lại

```bash
git fetch origin --tags
node scripts/git-evidence.mjs v1.0.0 1c0ec69   # đổi 1c0ec69 thành SHA cuối v2 khi #332 chốt
```

Script chỉ đọc dữ liệu (`git log`, `gh pr list`, `gh issue list`), in tổng số và bảng từng mẫu ở mục 6.

## 3. Kết quả

| Chỉ số | Người đánh giá (v1) | Nhóm kiểm chứng (v1) | v2 (tới `1c0ec69`) |
| --- | --- | --- | --- |
| Commit liên kết PR | 42/59 | **42/59 — khớp** | **18/18** |
| Liên kết trực tiếp tới issue | 13/42 | **12/42 — lệch 1** (14/42 nếu tính cả mô tả PR) | **17/18** (18/18 nếu tính cả mô tả PR) |
| Tên nhánh dạng số | 5/42 | **5/42 — khớp** (9/42 nếu tính cả nhánh `codex/<số>-…`) | **15/18** |
| PR quá 300 dòng | 21/42 | **21/42 — khớp** | **13/18** (8 PR có giải trình) |

**Kết luận:** ba trên bốn số của người đánh giá tái lập được chính xác. Số 13/42 chưa tái lập được: đếm trong commit message ra 12, đếm thêm mô tả PR ra 14 (thêm #211 nhắc #68 và #237 nhắc #138). Nhóm không biết người đánh giá dùng cách đếm nào nên **không** sửa số của họ, chỉ ghi cả hai con số đã kiểm chứng.

Ở v2, mọi commit trên `main` đều đi qua PR, và liên kết issue, đặt tên nhánh đã tốt hơn rõ. Kích thước PR **chưa** cải thiện tương ứng: 13/18 PR vượt 300 dòng.

## 4. Ngoại lệ và giới hạn dữ liệu

- **v1, 17 commit không qua PR:** 16 commit ngày 26/10/2026 (dựng repo, cấu hình board, tài liệu mẫu) và `e81ba70` ngày 17/11/2026 (đổi cổng DB trong `docker-compose`). Đây là push thẳng lên `main`, không có review.
- **v2, `19e52d0` (#350):** commit message không có số issue, nhưng PR #350 đóng #284 qua `closingIssuesReferences`, nên vẫn truy được tới issue.
- **v2, 3 nhánh không dạng số:** `docs/e4-f2-t2-lock-hide-dispute-matrix` (#344), `docs/e4-f2-t1-policy-decisions` (#342), `feat/E4-F3-T4-deposit-scheduler` (#350). Các nhánh này dùng mã task E4 thay cho số issue; tiêu đề commit vẫn có số issue (trừ #350).
- **v2, PR > 300 dòng không có giải trình theo mẫu:** #344 (317), #346 (3777), #342 (406), #337 (1196), #358 (935). Có giải trình: #353, #338, #340, #350, #349, #352, #359, #360.
- **v1, nhánh `codex/<số>-…`:** #212, #213, #232, #233 có số issue trong tên nhánh nhưng sai tiền tố quy ước. Nếu tính, v1 có 9/42.
- **Giới hạn:** thiếu liên kết không đồng nghĩa với bỏ qua quy trình. Mẫu v1 dựa vào mã task (`E0-F2-T1`, `E1-F4`…) trong tên nhánh và tiêu đề thay cho số issue. Script chỉ đếm `#N` và không hiểu mã task. Số review lấy theo GitHub API tại thời điểm chạy.

## 5. Bằng chứng duyệt mã và trình tự thiết kế

### 5.1 #249 — nhận xét cụ thể khi duyệt mã

- `dungbim49` chọn **Request changes** lúc `2026-12-14T15:23:27Z` trên commit `489acb0` ([review 6333569530](https://github.com/BTL-IT3180/gearloop/pull/249#pullrequestreview-6333569530)): chỉ ra xung đột logic với PR #251 vừa gộp, ở `src/server/services/deposit-ledger.service.ts`, thứ tự ghi sổ cọc so với chuyển trạng thái booking.
- `trunganhpham19` sửa ở commit `569cb9f` (`fix(disputes): settle deposit before resolving booking`) và báo lại lúc `2026-12-14T16:49:05Z` ([comment 7706711916](https://github.com/BTL-IT3180/gearloop/pull/249#issuecomment-7706711916)).
- `dungbim49` **Approve** lúc `2026-12-14T16:50:55Z` trên `569cb9f` ([review 6335230373](https://github.com/BTL-IT3180/gearloop/pull/249#pullrequestreview-6335230373)), ghi đã đồng bộ `main` `74227ad` và CI `unit`, `e2e`, `verify` xanh. Gộp lúc `16:51:00Z` thành `b328f68`.

### 5.2 #246 / #254 — thiết kế có trước mã hay không

| Tài liệu | Có trong repo từ | Mã của chức năng tương ứng |
| --- | --- | --- |
| ADR 001–007, `database-design.md` | `7aebf29`, 26/10/2026 (trước mọi PR tính năng) | PR tính năng đầu tiên #185 gộp 01/11/2026 |
| `api-contract.md` | Có trong `docs/` từ #197, 12/11/2026 | #200 (auth) gộp 16/11 và các PR sau |
| UML, ERD US-001…US-013 (#246) | Tạo `2026-12-14T05:07Z`, gộp `05:32Z`, 1 commit `04:55Z` | Phần lớn mã đã gộp trước: #214 (30/11), #217 (30/11), #221 (01/12), #230 (07/12), #236 (13/12). #249 (US-012) và #253 (US-013) gộp sau, cùng ngày |
| 16 wireframe (#254) | Commit đầu `2026-12-14T15:19Z`, gộp `15:51Z` | Giao diện đã gộp trước: #208 (17/11), #230 (07/12), #236 (13/12), #253 (`15:40Z` cùng ngày) |

**Kết luận:** ADR và thiết kế dữ liệu có trước mã. **Không** chứng minh được UML (#246) và wireframe (#254) có trước mã: cả hai được đưa vào repo ngày 14/12/2026, sau khi phần lớn mã tương ứng đã gộp. Có thể bản nháp tồn tại ngoài repo, nhưng Git không có bằng chứng nên nhóm không kết luận là thiết kế có trước.

## 6. Bảng từng mẫu

Sinh bằng `node scripts/git-evidence.mjs v1.0.0 1c0ec69`. Cột "Review" là số review trên PR; ⚠ đánh dấu PR > 300 dòng.

### 6.1 v1 (`v1.0.0`): 59 commit

- Commit liên kết PR: 42/59
- Issue trong commit message: 12/42 (tính thêm mô tả/closing của PR: 14/42)
- Nhánh dạng số: 5/42
- PR > 300 dòng: 21/42

| SHA | Ngày | PR | Nhánh | Issue (commit) | Issue (PR) | +/− | Review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ec69e7a` | 2026-10-26 | — | — | — | — | — | — |
| `0eda0ca` | 2026-10-26 | — | — | — | — | — | — |
| `7aebf29` | 2026-10-26 | — | — | — | — | — | — |
| `a2c5ef2` | 2026-10-26 | — | — | — | — | — | — |
| `829bc7c` | 2026-10-26 | — | — | — | — | — | — |
| `624e8c8` | 2026-10-26 | — | — | — | — | — | — |
| `7b42788` | 2026-10-26 | — | — | — | — | — | — |
| `f6ac1cb` | 2026-10-26 | — | — | — | — | — | — |
| `552c3af` | 2026-10-26 | — | — | — | — | — | — |
| `b2e6667` | 2026-10-26 | — | — | — | — | — | — |
| `7784f51` | 2026-10-26 | — | — | — | — | — | — |
| `5a90e72` | 2026-10-26 | — | — | — | — | — | — |
| `aaf5af8` | 2026-10-26 | — | — | — | — | — | — |
| `d22fb88` | 2026-10-26 | — | — | — | — | — | — |
| `a008731` | 2026-10-26 | — | — | — | — | — | — |
| `a5c76a3` | 2026-10-26 | — | — | — | — | — | — |
| `f45de5b` | 2026-10-31 | #182 | `feat/60-contributing` | — | — | 605 ⚠ | 1 |
| `04f3aa3` | 2026-11-01 | #184 | `feat/45-dev-setup` | — | — | 82 | 2 |
| `470696f` | 2026-11-01 | #185 | `feat/e0-f1-t3-prisma-schema-migrations` | — | — | 1778 ⚠ | 1 |
| `07e90bc` | 2026-11-02 | #186 | `feat/63-ci-gate` | #63 | #63 | 8 | 1 |
| `ae599d0` | 2026-11-05 | #193 | `feat/64-error-catalog-validation` | #64 | #64 | 502 ⚠ | 1 |
| `5262325` | 2026-11-11 | #194 | `feat/E0-F2-T1` | — | — | 180 | 1 |
| `6350a14` | 2026-11-12 | #196 | `refactor/owner-renter-naming` | — | — | 567 ⚠ | 1 |
| `f1742e4` | 2026-11-12 | #197 | `docs/repo-audit-cleanup` | — | — | 4620 ⚠ | 1 |
| `bf235ef` | 2026-11-15 | #199 | `feat/E0-F4-seed-test-plan` | — | — | 642 ⚠ | 1 |
| `2c18a0b` | 2026-11-16 | #200 | `feat/E0-F2-T2-auth-session` | — | — | 695 ⚠ | 2 |
| `efe5e9a` | 2026-11-16 | #207 | `fix/auth-session-docker-host` | — | — | 24 | 1 |
| `9029af6` | 2026-11-17 | #208 | `feat/E0-F3-UI-primitives-AppShell-v2` | — | — | 3895 ⚠ | 1 |
| `e81ba70` | 2026-11-17 | — | — | — | — | — | — |
| `97c1590` | 2026-11-30 | #211 | `feat/E0-F2-T3-rbac` | — | #68 | 139 | 2 |
| `faab0db` | 2026-11-30 | #215 | `chore/ratify-decisions-error-catalog` | — | — | 139 | 1 |
| `7ccb5e7` | 2026-11-30 | #214 | `feat/e1-f2-create-manage-item` | — | — | 1247 ⚠ | 2 |
| `4ed2bdd` | 2026-11-30 | #216 | `feat/schema-cancelled-and-notifications` | — | — | 167 | 1 |
| `5a3da00` | 2026-11-30 | #212 | `codex/81-auth-session-tests` | #81 | #81, #109 | 305 ⚠ | 1 |
| `4c1759a` | 2026-11-30 | #213 | `codex/82-auth-role-coverage` | #82 | #82, #81 | 131 | 1 |
| `9b8622f` | 2026-11-30 | #219 | `test/e1-f5-t5-e2e-items` | — | — | 108 | 1 |
| `63c22c8` | 2026-11-30 | #218 | `feat/e1-f5-t2-test-db-helpers` | — | — | 290 | 1 |
| `b43d5a8` | 2026-11-30 | #217 | `feat/e2-f2-notifications-mvp` | — | — | 1879 ⚠ | 1 |
| `08416c9` | 2026-12-01 | #221 | `feat/E1-F4-public-item-search` | — | — | 2925 ⚠ | 1 |
| `dc77e6c` | 2026-12-07 | #230 | `feat/s2-marketplace-ui` | #84, #134, #135 | #84, #134, #135 | 7895 ⚠ | 1 |
| `42960ce` | 2026-12-07 | #231 | `fix/bookings-lifecycle-race-test` | — | — | 62 | 1 |
| `b9049b2` | 2026-12-10 | #232 | `codex/137-auto-deposit-release` | #137 | #137 | 273 | 1 |
| `64357f1` | 2026-12-10 | #233 | `codex/160-admin-claim-review` | #160 | #160, #151, #156, #157, #163, #161 | 395 ⚠ | 1 |
| `a853d3f` | 2026-12-13 | #236 | `feat/e3-f1-f2-pickup-return` | — | — | 3937 ⚠ | 1 |
| `4f007d8` | 2026-12-14 | #241 | `fix/e2e-app-shell-hydration-flake` | — | — | 33 | 1 |
| `2fe6b67` | 2026-12-14 | #238 | `docs/qa-us010-us011` | #170 | #170 | 45 | 1 |
| `05cc082` | 2026-12-14 | #239 | `docs/demo-script-s3` | #171 | #171 | 22 | 1 |
| `215d044` | 2026-12-14 | #240 | `docs/qa-us013-regression` | #172 | #172 | 17 | 1 |
| `4b64740` | 2026-12-14 | #246 | `docs/gearloop-uml` | — | — | 1779 ⚠ | 1 |
| `593ccb9` | 2026-12-14 | #247 | `fix/docker-build-ignore-test-files` | — | — | 11 | 1 |
| `74f3af0` | 2026-12-14 | #237 | `feat/E2-F5-T5` | — | #138 | 903 ⚠ | 2 |
| `15d8051` | 2026-12-14 | #250 | `docs/duc-architecture-release` | — | — | 77 | 1 |
| `382ede4` | 2026-12-14 | #248 | `docs/design-patterns-singleton-observer-and-demo-guide` | — | — | 230 | 1 |
| `8dd20b5` | 2026-12-14 | #252 | `feat/E2-F5-T7` | — | — | 70 | 1 |
| `babe1ea` | 2026-12-14 | #251 | `feat/E2-F5-T6-deposit-race` | — | — | 129 | 1 |
| `48a6254` | 2026-12-14 | #253 | `feat/e3-f4-admin-moderation` | #165, #166 | — | 4068 ⚠ | 1 |
| `590d230` | 2026-12-14 | #254 | `docs/wireframes` | — | — | 1389 ⚠ | 1 |
| `74227ad` | 2026-12-14 | #255 | `docs/final-qa-and-reports` | — | — | 690 ⚠ | 1 |
| `b328f68` | 2026-12-14 | #249 | `feat/161-claim-settlement` | #161 | #161, #162, #163, #164 | 1095 ⚠ | 2 |

### 6.2 v2 (`v1.0.0..1c0ec69`): 18 commit

- Commit liên kết PR: 18/18
- Issue trong commit message: 17/18 (tính thêm mô tả/closing của PR: 18/18)
- Nhánh dạng số: 15/18
- PR > 300 dòng: 13/18

| SHA | Ngày | PR | Nhánh | Issue (commit) | Issue (PR) | +/− | Review |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `3547dba` | 2026-12-17 | #336 | `chore/275-pr-review-process` | #275 | #275 | 152 | 1 |
| `bf8a346` | 2026-12-17 | #344 | `docs/e4-f2-t2-lock-hide-dispute-matrix` | #278 | #278, #258 | 317 ⚠ | 1 |
| `c4858ef` | 2026-12-17 | #343 | `fix/329-logout-stale-session` | #329, #305 | #329, #305, #279, #275 | 15 | 1 |
| `4d7c1db` | 2026-12-17 | #346 | `fix/280-sync-moderation-q9` | #280 | #280, #258 | 3777 ⚠ | 3 |
| `7ce5c75` | 2026-12-17 | #342 | `docs/e4-f2-t1-policy-decisions` | #277 | #277, #258 | 406 ⚠ | 4 |
| `040bfd2` | 2026-12-18 | #337 | `fix/281-private-photo-auth` | #281, #280 | #281 | 1196 ⚠ | 1 |
| `50c18fd` | 2026-12-18 | #353 | `fix/283-condition-report-immutable` | #283, #281, #282, #280 | #283, #281, #282, #275 | 383 ⚠ | 2 |
| `cc3294a` | 2026-12-18 | #338 | `fix/282-upload-cleanup-storage` | #281, #282, #280 | #282, #281 | 551 ⚠ | 3 |
| `7cc6011` | 2026-12-18 | #339 | `chore/307-exclude-generated-files` | #307 | #307 | 58 | 1 |
| `a9e1da7` | 2026-12-18 | #340 | `chore/306-dependency-audit-pinning` | #306 | #306 | 1784 ⚠ | 1 |
| `19e52d0` | 2026-12-18 | #350 | `feat/E4-F3-T4-deposit-scheduler` | — | #284, #275 | 429 ⚠ | 1 |
| `9f229cb` | 2026-12-18 | #358 | `fix/285-claim-open-validation` | #285 | #285, #259 | 935 ⚠ | 1 |
| `b1b66a6` | 2026-12-18 | #349 | `fix/279-route-role-guard` | #279 | #279, #275 | 376 ⚠ | 1 |
| `ff85430` | 2026-12-18 | #352 | `fix/287-item-edit-archive-lock` | #287, #281 | #287, #275 | 544 ⚠ | 1 |
| `92553de` | 2026-12-18 | #359 | `fix/286-claim-resolve-vnd-reason` | #286, #285 | #286 | 1037 ⚠ | 1 |
| `e27efed` | 2026-12-18 | #348 | `fix/329-clear-filters-release` | #329 | #329, #305, #275 | 14 | 1 |
| `3dafe79` | 2026-12-18 | #341 | `ci/305-release-image-e2e` | #305, #329 | #305, #306, #275 | 149 | 1 |
| `1c0ec69` | 2026-12-18 | #360 | `docs/314-voucher-wallet-contract` | #314, #315, #316 | #314, #266, #315, #316 | 329 ⚠ | 1 |
