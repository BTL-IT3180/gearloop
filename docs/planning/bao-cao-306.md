# GearLoop #306 (`E4-F7-T5`) · Rà soát phụ thuộc và ghim phiên bản an toàn

- **Issue liên quan:** [#306](https://github.com/BTL-IT3180/gearloop/issues/306) · Cặp P1 (`@Duc140610`, `@dungbim49`) · Người phụ trách theo dõi: Dũng (`@dungbim49`).
- **Mốc đối chiếu:** `main` tại `b328f68`, ngày 17/12/2026. Kiểm tra bằng `gh` (PR Dependabot, advisory), `npm audit`, `npm outdated` và log CI `main` run [49340117992](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992).
- **Quyết định nhóm cho Sprint 4:** chỉ cập nhật trong cùng major; mọi bản nâng major ghi ngoại lệ, **hết hạn 15/01/2027**, không nâng trước hạn chót 21/12/2026 để tránh vỡ tương thích.
- **Giữ nguyên:** lockfile v3 (`"lockfileVersion": 3`) và cài đặt bằng `npm ci` trong CI và `Dockerfile`.

## 1. Kiểm chứng số liệu người đánh giá nêu

| Nhận định | Kết quả kiểm chứng ngày 17/12/2026 |
| --- | --- |
| 28 PR do công cụ tự động tạo đã đóng | **Đúng.** 28 PR Dependabot (#47–#245), tất cả `CLOSED`, không PR nào được merge. Chi tiết mục 2. |
| ESLint không còn được khuyến nghị | **Đúng.** Log CI: `npm warn deprecated eslint@9.39.5: This version is no longer supported`. |
| 17 cảnh báo bảo mật (3 nghiêm trọng, 6 cao, 8 trung bình) | **Không xác minh được trên GitHub:** API trả `Dependabot alerts are disabled for this repository (HTTP 403)`. Đối chiếu thay thế bằng `npm audit`: **19 gói** (4 critical, 6 high, 9 moderate). `npm audit` đếm theo gói, GitHub đếm theo advisory, và có advisory mới công bố sau ngày đánh giá (ví dụ vite GHSA-p4f5-76q4-ffq7 ngày 16/12/2026). Chi tiết mục 3. |

## 2. Danh mục 28 PR Dependabot

| PR | Gói | Đề xuất | Trạng thái | Quyết định | Phụ trách · hạn |
| --- | --- | --- | --- | --- | --- |
| #202, #204 | `tailwindcss`, `@tailwindcss/postcss` | 4.3.3 → 4.3.5 | Đã kiểm chứng | **Đã áp dụng** trong PR này (4.3.5) | — |
| #226, #244 | `@playwright/test` | 1.56.1 → 1.65.2 / 1.66.0 | Đã kiểm chứng | **Đã áp dụng** 1.66.0, e2e pass trên 2 runner (mục 5) | — |
| #54, #205 | `jose` | 5.10.0 → 6.x | Đã kiểm chứng | **Không còn áp dụng:** cây phụ thuộc không còn `jose` 5; hiện chỉ có `jose@6.3.1` qua `@auth/core` | — |
| #47, #49 | `actions/setup-node`, `actions/checkout` | v4 → v7 | Đã kiểm chứng | **Một phần:** nâng lên v5 (runtime Node 24, hết cảnh báo Node 20) và ghim SHA. v6/v7 là major → ngoại lệ | Dũng · 15/01/2027 |
| #51, #203, #242 | `next` | 15.5.28 → 16.x | Đã kiểm chứng | **Ngoại lệ (major).** Đã nâng trong 15.x lên 15.5.31 (vá 3 advisory Next) | Dũng · 15/01/2027 |
| #52, #225, #245 | `eslint-config-next` | 15.5.28 → 16.x | Đã kiểm chứng | **Ngoại lệ (major, đi cùng Next 16).** Đã nâng lên 15.5.31 | Dũng · 15/01/2027 |
| #191, #229 | `eslint` | 9.39.5 → 10.x | Đã kiểm chứng | **Ngoại lệ (major).** ESLint 9 vẫn chạy được nhưng không còn hỗ trợ; nâng cùng Next 16 / `eslint-config-next` 16 | Dũng · 15/01/2027 |
| #53, #190 | `prisma`, `@prisma/client` | 6.19.3 → 7.10.1 | Đã kiểm chứng | **Ngoại lệ (major).** Prisma 7 bỏ `package.json#prisma`, cần `prisma.config.ts`; thay đổi quy trình DB phải được DB OWNER duyệt | Dũng · 15/01/2027 |
| #188, #206, #210, #227 | `vitest` | 3.2.7 → 5.x | Đã kiểm chứng | **Ngoại lệ (major).** Lỗ hổng chỉ ảnh hưởng môi trường test, không vào bản production | Dũng · 15/01/2027 |
| #189 | `zod` | 3.25.76 → 4.6.7 | Đã kiểm chứng | **Ngoại lệ (major).** Zod 4 đổi API; toàn bộ validation phải rà lại | Dũng · 15/01/2027 |
| #209 | `typescript` | 5.9.3 → 7.0.2 | Đã kiểm chứng | **Ngoại lệ (major)** | Dũng · 15/01/2027 |
| #50, #228, #243 | `@types/node` | 20.x → 26.x | Đã kiểm chứng | **Ngoại lệ (major).** Phải khớp runtime Node 20 đang dùng; nâng cùng lúc nâng Node | Dũng · 15/01/2027 |
| #192 | `bcryptjs`, `@types/bcryptjs` | 2.4.3 → 3.x | Đã kiểm chứng | **Ngoại lệ (major).** Phải kiểm tra tương thích hash mật khẩu đã lưu | Dũng · 15/01/2027 |

## 3. Danh mục lỗ hổng `npm audit`

Trước: 19 gói (4 critical · 6 high · 9 moderate). **Sau PR này: 9 gói (2 critical · 5 high · 2 moderate)**, tất cả là ngoại lệ đã ghi dưới đây.

| Gói | Mức | Advisory | Phạm vi ảnh hưởng | Quyết định | Phụ trách · hạn |
| --- | --- | --- | --- | --- | --- |
| `vite` 7.3.7 | critical | GHSA-p4f5-76q4-ffq7 | dev server (qua vitest) | **Đã sửa** → 7.3.8 | — |
| `cross-spawn` 7.0.6 | critical | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f | công cụ dev, chỉ khai thác được trên Windows | **Đã sửa** → 7.1.2 | — |
| `next` 15.5.28 | moderate | GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385 | runtime | **Đã sửa** → 15.5.31. `npm audit` vẫn báo `next` vì `postcss` lồng bên trong (dòng `postcss` dưới) | — |
| `effect` 3.21.0 | high | GHSA-7589-6fvf-x4pw | CLI Prisma (`@prisma/config`) | **Đã sửa** bằng `overrides: { "effect": "^3.22.1" }` → 3.22.6 (cùng major) | — |
| `minimatch`, `semver`, 5 gói `@typescript-eslint/*` | moderate | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4, GHSA-rfgr-cjwv-66j6 | lint, công cụ dev | **Đã sửa** (`npm audit fix`) | — |
| `postcss` 8.5.31 (gốc) | high | GHSA-6g55-p6wh-862q, GHSA-r28c-9q8g-f849, GHSA-qx2v-qp2m-jg93, GHSA-fxqj-rqcc-2cmp | build CSS | **Đã sửa** → 8.5.35 | — |
| `postcss` 8.4.31 (trong `next`) | high | như trên | chỉ lúc build, xử lý CSS do nhóm viết, không nhận CSS từ người dùng | **Ngoại lệ:** Next 15 ghim cứng 8.4.31; hết khi lên Next 16 | Dũng · 15/01/2027 |
| `vitest`, `tinypool`, `@vitest/mocker` | 2 critical · 1 moderate | GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr, GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8 | chỉ test runner, không vào production | **Ngoại lệ (cần Vitest ≥ 4.1.12, major)** | Dũng · 15/01/2027 |
| `zod` 3.25.76 | high | GHSA-mrhx-c7xc-m3w5 | runtime: validate input API | **Ngoại lệ (cần Zod ≥ 4.6.6, major).** Rủi ro: tốn bộ nhớ khi validate collection quá lớn | Dũng · 15/01/2027 |
| `prisma`, `@prisma/config`, `deepmerge-ts` 7.1.5 | high | GHSA-ggr8-5vv4-36mx | CLI Prisma (migrate/seed), đọc cấu hình do nhóm viết | **Ngoại lệ:** Prisma 6.19.3 là bản 6.x cuối, ghim cứng `deepmerge-ts` 7; cần Prisma 7 | Dũng · 15/01/2027 |

## 4. Cảnh báo khác trong log CI

| Cảnh báo | Quyết định | Phụ trách · hạn |
| --- | --- | --- |
| `Node.js 20 is deprecated` cho `actions/checkout@v4`, `actions/setup-node@v4` | **Đã sửa:** v5.1.0 / v5.0.0 (Node 24). Run thử không còn cảnh báo | — |
| `npm warn deprecated eslint@9.39.5` | **Ngoại lệ** (xem #191/#229) | Dũng · 15/01/2027 |
| `package.json#prisma` deprecated | **Ngoại lệ:** chuyển sang `prisma.config.ts` cùng Prisma 7 | Dũng · 15/01/2027 |
| Runtime Node 20 (CI `node-version: 20`, `node:20-alpine`) đã hết hỗ trợ | **Ngoại lệ:** nâng Node 22/24 là major, làm sau Sprint 4 | Dũng · 15/01/2027 |
| `DEP0040 punycode` | Cảnh báo từ phụ thuộc gián tiếp, không ảnh hưởng chạy; tự hết khi các gói gốc cập nhật | — |

## 5. Thử Playwright trên 2 runner

Workflow tạm (đã gỡ khỏi nhánh), run [49996377241](https://github.com/BTL-IT3180/gearloop/actions/runs/49996377241), commit `345aee4`, Playwright 1.66.0, Node 20:

| Runner | Hệ điều hành thực tế | Kết quả |
| --- | --- | --- |
| `ubuntu-24.04` (đang ghim) | Ubuntu 24.04.5 LTS | `42 passed (3.8m)` · job 154111930690 |
| `ubuntu-latest` | Ubuntu 26.04.1 LTS | `42 passed (2.7m)` · job 154111930291 |

**Quyết định:** giữ ghim `ubuntu-24.04` để môi trường CI cố định (đúng mục tiêu ghim phiên bản của issue). Lý do ghim cũ (Playwright 1.56 không cài được chromium trên 26.04) đã hết; comment trong `ci.yml` đã cập nhật để nhóm có thể chuyển sang 26.04 bằng một PR riêng khi cần. Dòng log `JWTExpired` trong e2e cũng có ở `main` (run 49340117992), không do thay đổi này gây ra.

## 6. So sánh thay đổi cấu hình

| Hạng mục | Trước | Sau |
| --- | --- | --- |
| Nhóm cập nhật npm | Mỗi gói một PR, kể cả minor/patch | Nhóm `npm-production` và `npm-development` gộp minor + patch; **major vẫn tách từng PR** |
| GitHub Actions | `@v4` (tag di động) | `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0`, `actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5.0.0`; nhóm minor/patch |
| Docker trong Dependabot | Không có | Thêm ecosystem `docker` (`Dockerfile`) và `docker-compose` (`docker-compose.yml`), chạy thứ Hai |
| Ảnh `Dockerfile` | `node:20-alpine` | `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293` |
| Ảnh `docker-compose.yml` | `postgres:16-alpine` | `postgres:16-alpine@sha256:32d89e53fae4fdd5b1dfc4d5b3bab30ddc63bc11828467ac89f80e4fcb9ae585` |
| Service DB trong CI | `postgres:16` | `postgres:16@sha256:a58e0deb74f7f4e9241cabc21dc18b9ba9d1e6d311fe099edbfd52fc8692c811`. Dependabot không quét ảnh service trong workflow → cập nhật digest thủ công trong buổi rà soát tuần |
| Lockfile | v3, `npm ci` | Giữ nguyên v3 và `npm ci`; lockfile sinh bằng npm 11 để giữ trường `libc` (npm 10 xoá trường này) |

Digest là manifest list đa nền tảng lấy từ Docker Hub ngày 17/12/2026.

## 7. Lịch rà soát và quyền cảnh báo

- **Rà soát hằng tuần (Dũng, `@dungbim49`), sau khi Dependabot chạy sáng thứ Hai:** 21/12/2026, 28/12/2026, 04/01/2027, 11/01/2027. Mỗi buổi: xử lý PR nhóm minor/patch, cập nhật digest `postgres:16` trong `ci.yml`, ghi kết quả vào issue #306.
- **Hạn ngoại lệ 15/01/2027:** rà từng dòng ngoại lệ ở mục 2–4 → nâng major qua issue riêng hoặc gia hạn kèm lý do.
- **Dependabot alerts:** đang **tắt** (API 403); bật tính năng này cần quyền admin repo. Đã giao quản trị viên repo **QuocAnh-Nguyen** bật *Settings → Code security → Dependabot alerts*; sau khi bật, đối chiếu lại danh sách cảnh báo với mục 3.
