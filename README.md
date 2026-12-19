# GearLoop — Sàn cho thuê thiết bị ngang hàng

**Dự án môn IT3180 — Nhập môn Công nghệ phần mềm.** Web app cho thuê thiết bị
(máy ảnh, dụng cụ, đồ cắm trại) giữa các sinh viên: mỗi lượt thuê là một khung
ngày rõ ràng, một khoản cọc có sổ sách và một cặp biên bản tình trạng máy.

- **Môi trường triển khai:** Đóng gói qua Docker Compose tại `http://localhost:4300` hoặc chạy trực tiếp trên trình duyệt qua [GitHub Codespaces](./docs/guides/setup.md#2-cách-1--github-codespaces-khuyên-dùng).

> ⚠️ **Đây là sản phẩm học tập phục vụ demo, không phải production.** Mật khẩu
> demo chung cho mọi tài khoản, chưa có cổng thanh toán thật (tiền cọc là sổ
> ghi nội bộ). Quyết định thiết kế nằm trong [docs/architecture/adrs/](./docs/architecture/adrs/).

---

## Mục lục

- [Chạy trong 2 phút](#chạy-trong-2-phút)
- [Tài khoản demo](#tài-khoản-demo)
- [Bối cảnh: vấn đề GearLoop giải quyết](#bối-cảnh-vấn-đề-gearloop-giải-quyết)
- [Lộ trình 6 tuần (Scrum)](#lộ-trình-6-tuần-scrum)
- [Kiến trúc](#kiến-trúc)
- [Mô hình dữ liệu](#mô-hình-dữ-liệu)
- [API](#api)
- [Chạy không dùng Docker](#chạy-không-dùng-docker)
- [Kiểm thử và lint](#kiểm-thử-và-lint)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Tài liệu kỹ thuật](#tài-liệu-kỹ-thuật)

---

## Chạy trong 2 phút

**Cần có:** [Docker Desktop](https://www.docker.com/products/docker-desktop/)
đang chạy. Không cần cài Node.js hay PostgreSQL.

```bash
git clone git@github.com:BTL-IT3180/gearloop.git
cd gearloop
docker compose up --build
```

Đợi tới khi log hiện `Ready`, rồi mở `http://localhost:4300`. App tự chạy
migration và nạp dữ liệu mẫu ở lần khởi động đầu tiên.

### Cổng sử dụng

| Dịch vụ | Cổng | Ghi chú |
| --- | --- | --- |
| Ứng dụng GearLoop | `4300` | Next.js phục vụ **cả giao diện lẫn API** |
| PostgreSQL | `55433` | Cổng lạ tránh đụng PostgreSQL 5432 có sẵn trên máy |

```bash
docker compose up -d          # chạy nền
docker compose logs -f app    # xem log ứng dụng
docker compose down           # dừng, GIỮ dữ liệu
docker compose down -v        # dừng và XOÁ SẠCH dữ liệu
```

---

## Tài khoản demo

Trong tài liệu, **Owner** là chủ thiết bị và **Renter** là người thuê.
Tên role trong schema/API là `OWNER`, `RENTER` và `ADMIN`.

**Mật khẩu cho mọi tài khoản: `demo123`**

| Vai trò | Email | Làm được gì |
| --- | --- | --- |
| Quản trị (Admin) | `admin@gearloop.local` | Quản lý user, category/checklist, xét khiếu nại, xem audit log |
| Chủ thiết bị (Owner) | `mai@gearloop.local` | Đăng tin máy ảnh, quản lý giá/cọc, duyệt booking, ghi biên bản |
| Chủ thiết bị (Owner) | `lan@gearloop.local` | Đăng tin đồ cắm trại, quản lý giá/cọc, duyệt booking |
| Người thuê (Renter) | `an@gearloop.local` | Tìm thiết bị, đặt theo khung ngày, nhận đồ, khiếu nại |
| Người thuê (Renter) | `linh@gearloop.local` | |
| Người thuê (Renter) | `huy@gearloop.local` | |

> Ghi chú phạm vi: **đánh giá (`Review`)** và **chặn ngày bảo trì (`CalendarDayKind.BLOCKED`)** mới chỉ có trong cấu trúc dữ liệu (`prisma/schema.prisma`), **chưa phải tính năng đã phát hành** trong giao diện hay API.

### Thử luồng demo nhanh

1. Đăng nhập `an@gearloop.local` (Renter) → chọn **"Máy ảnh Sony A7 III + lens 28-70mm"** → xem khung ngày trống.
2. Đặt 2 ngày → thấy tiền cọc được **giữ** (`DEPOSIT_HELD`) trong sổ cọc.
3. Đăng xuất, vào `mai@gearloop.local` (Owner) → **Duyệt** booking (`APPROVED`).
4. Vào lại `an@gearloop.local` xác nhận **nhận máy** kèm biên bản (`PICKED_UP`); sau đó `mai@gearloop.local` xác nhận **trả máy** (`RETURNED`). Sau khi hết cửa sổ khiếu nại, cron nền tự động giải phóng cọc; trang lịch sử chỉ đọc trạng thái và sổ cọc.
5. Thử chống đặt chồng: đặt trùng khung ngày vừa chốt → bị từ chối ngay ở tầng transaction.

---

## Bối cảnh: vấn đề GearLoop giải quyết

**Người thuê** không dám thuê thiết bị đắt vì hai nỗi sợ có dẫn chứng thật:
lịch bị đặt chồng (các sàn thuê lớn phải khuyến cáo chủ đồng bộ lịch tay) và
bị tính tiền hư hỏng không có căn cứ. **Chủ thiết bị** chỉ dám cho thuê khi
có cọc giữ trước, biên bản tình trạng làm chứng cứ, và lịch chặn chồng ở tầng
database. GearLoop giải quyết cả hai bằng cơ chế CRUD thuần túy — không AI.
Chi tiết nghiệp vụ: [docs/requirements/business-rules.md](./docs/requirements/business-rules.md).

## Lộ trình 6 tuần (Scrum)

| Sprint | Chủ đề | Mốc chính |
| --- | --- | --- |
| S1 (27/10–2/11) | Walking skeleton | Auth + RBAC + Item CRUD, **deploy URL ngày 3** |
| S2 (3–9/11) | Core loop | Đặt lịch end-to-end, sổ cọc, alpha nội bộ |
| S3 (10–16/11) | Sad paths + Beta | Khiếu nại, chặn ngày, huỷ; **mở beta cho lớp** |
| S4 (17–23/11) | Fix the beta | Sửa bug beta, beta vòng 2 |
| S5 (24–30/11) | Harden & docs | Seed demo, test case trắng/đen hộp |
| S6 (1–7/12) | Freeze & demo | Đóng băng tính năng, thuyết trình |

Chi tiết: [docs/planning/sprints/ROADMAP.md](./docs/planning/sprints/ROADMAP.md).

---

## Kiến trúc

```
Trình duyệt (Next.js App Router)
        │  HTTP + JSON
        ▼
   Route handlers (src/app/api/**)     ← tầng HTTP, mỏng
        │
   Services  ──►  Repositories  ──►  Prisma Client
   (nghiệp vụ)    (toàn bộ query)      (kết nối)
        │                                    │
        ▼                                    ▼
   requireRole (RBAC 3 vai trò)        PostgreSQL 16
```

Nguyên tắc mirror từ template MedBook: **mỗi tầng chỉ gọi tầng ngay dưới nó**.
Route nhận request, Service giữ nghiệp vụ + transaction, Repository giữ toàn
bộ query. Hợp đồng từng tầng:
[docs/architecture/adrs/006-layered-architecture.md](./docs/architecture/adrs/006-layered-architecture.md).
Đối chiếu MVC & Design Patterns:
[docs/architecture/design-patterns.md](./docs/architecture/design-patterns.md).

### Cấu trúc thư mục

```
.
├── src/
│   ├── app/                   giao diện (gồm (app)/admin/) + api/ (route handlers — tầng HTTP)
│   ├── features/              UI + logic theo miền (auth, items, bookings, disputes, admin, ...)
│   ├── lib/
│   │   ├── auth.ts            helper đọc user/session phía server
│   │   └── validation/        Zod schemas dùng chung (auth, item, booking, condition-report, ...)
│   ├── server/
│   │   ├── services/          nghiệp vụ, transaction
│   │   ├── repositories/      toàn bộ query Prisma
│   │   ├── middleware/        requireRole, route-access (RBAC 3 vai trò)
│   │   ├── utils/             validation.ts, claim-validation.ts và helper server
│   │   ├── api/withApi.ts     gói { data } / bắt AppError → { error }
│   │   ├── errors.ts
│   │   └── db/client.ts       Prisma singleton
│   └── db/seed.ts             seed demo (idempotent)
├── prisma/
│   ├── schema.prisma          NGUỒN SỰ THẬT schema (20 models; mốc v1.0.0: 19 models)
│   └── migrations/            9 SQL migrations (mốc v1.0.0: 7 migrations)
├── tests/                     vitest — cần database đang chạy
├── e2e/                       playwright — smoke test trình duyệt
├── docs/                      tài liệu kỹ thuật (mục lục: docs/README.md)
├── AGENTS.md                  luật cho AI agent + người code
├── Dockerfile · docker-compose.yml
└── .github/                   CI + issue/PR templates
```

### Công nghệ

Next.js 15 · TypeScript strict · PostgreSQL 16 · Prisma · Tailwind v4 ·
Auth.js Credentials + bcrypt · JWT session cookie · Docker Compose · GitHub Actions · Vitest.
Lý do từng lựa chọn nằm trong [docs/architecture/adrs/](./docs/architecture/adrs/).

---

## Mô hình dữ liệu

**20 bảng** (20 model trong `prisma/schema.prisma`; mốc `v1.0.0` có 19 model, sau đó bổ sung `ConditionPhotoUpload` qua migration `20261217000000_add_condition_photo_uploads`): `User`, `RevokedAuthSession`, `Category`, `ChecklistTemplateItem`, `Item`, `ItemPhoto`, `RateTier`, `DepositPolicy`, `CalendarDay`, `Booking`, `RentalVoucher`, `ConditionReport`, `ConditionPhotoUpload`, `ConditionReportEntry`, `DamageClaim`, `DepositLedger`, `Review`, `PolicySetting`, `AuditLog`, `Notification`.

Một (thiết bị, ngày) có đúng một dòng CalendarDay nhờ `UNIQUE(itemId, date)`.
Chống đặt chồng còn cần UPDATE có điều kiện FREE, kiểm tra đủ số ngày và rollback
trong transaction; unique không ngăn ghi đè cùng dòng. Migration bổ sung các
ràng buộc lịch/booking và sổ cọc ở DB. Riêng bảng `Review` (đánh giá) và giá trị
`CalendarDayKind.BLOCKED` (chặn ngày bảo trì) mới chỉ tồn tại ở tầng schema,
chưa có API/UI phát hành.
Chi tiết: [docs/architecture/database-design.md](./docs/architecture/database-design.md).

---

## API

Hầu hết endpoint nghiệp vụ trả JSON qua `withApi()`: thành công → `{ "data": ... }`,
thất bại → `{ "error": "...", "code": "ERR-USR-xxx hoặc ERR-SYS-xxx" }`. Hai ngoại lệ:
**Auth.js** (`/api/auth/[...nextauth]`, phản hồi/cookie/redirect theo giao thức Auth.js)
và **tải/đọc ảnh biên bản nhị phân** (`POST /api/uploads/condition-photos` nhận
`multipart/form-data`, `GET /api/uploads/condition-photos/:filename` trả trực tiếp dữ liệu
ảnh `image/jpeg`/`image/png`). Bảng đầy đủ, luồng xử lý từng endpoint và catalog lỗi:
[docs/architecture/api-contract.md](./docs/architecture/api-contract.md).

| Method | Đường dẫn | Vai trò | Trạng thái | Mô tả |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | công khai | ✅ | Kiểm tra app + database |
| `GET/POST` | `/api/auth/[...nextauth]` | công khai | ✅ | Auth.js handlers (ngoại lệ định dạng Auth.js) |
| `GET` | `/login` | công khai | ✅ | Đăng nhập bằng email/mật khẩu |
| Server Action | `loginAction` / `logoutAction` | công khai / đã đăng nhập | ✅ | Đăng nhập Credentials và đăng xuất, thu hồi phiên |
| `POST` | `/api/auth/register` | công khai | 🚧 | Đăng ký (chưa triển khai) |
| `GET` | `/api/me` | đã đăng nhập | 🚧 | Thông tin user hiện tại (chưa triển khai) |
| `GET` | `/api/items/search?from=&to=` | công khai | ✅ | Tìm thiết bị công khai theo từ khóa/danh mục/khung ngày — **ai cũng gọi được**, không dùng `/available` |
| `GET` | `/api/items/:id` | công khai | ✅ | Chi tiết tin công khai (ảnh, bậc giá, cọc, ngày trống) |
| `GET/POST` | `/api/items` | Owner | ✅ | Danh sách thiết bị của tôi & tạo tin mới |
| `GET` | `/api/items/mine` · `/api/items/mine/:id` | Owner (`:id`: Owner/Admin) | ✅ | Danh sách và chi tiết tin của Owner (`/api/items/mine/:id` chỉ hỗ trợ `GET`) |
| `PATCH` | `/api/items/:id` | Owner | ✅ | Cập nhật/lưu trữ tin thiết bị (`US-003`) |
| `GET/POST` | `/api/bookings` | Renter | ✅ | Danh sách đơn thuê & đặt lịch (transaction: booking + lịch + cọc) |
| `POST` | `/api/bookings/:id/approve` · `/reject` · `/cancel` | Owner / Renter | ✅ | Duyệt, từ chối hoặc hủy đơn trước khi nhận đồ |
| `GET` | `/api/bookings/:id/handover` | Renter / Owner / Admin | ✅ | Xem checklist và biên bản giao nhận `PICKUP`/`RETURN` |
| `POST` | `/api/bookings/:id/pickup` | **Renter** | ✅ | Người thuê xác nhận nhận đồ + biên bản `PICKUP` |
| `POST` | `/api/bookings/:id/return` | **Owner** | ✅ | Chủ đồ xác nhận trả đồ + biên bản `RETURN` |
| `POST/GET` | `/api/uploads/condition-photos*` | Renter/Owner · đã đăng nhập | ✅ | Tải lên (`multipart/form-data`) và đọc ảnh biên bản (binary) |
| `POST` | `/api/claims` | Owner / Renter của booking | ✅ | Mở khiếu nại hư hỏng trong cửa sổ 48h |
| `POST` | `/api/admin/claims/:id/review` · `/resolve` | Admin | ✅ | Tiếp nhận xem xét và phân xử khiếu nại + trừ/hoàn cọc |
| `GET/POST` | `/api/admin/users*` · `/api/admin/items*` · `/api/admin/audit-logs` · `/api/admin/bookings/:id/cancel` | Admin | ✅ | Quản trị tài khoản (khóa/mở), tin đăng (ẩn/khôi phục), hủy khẩn cấp và xem nhật ký kiểm toán |

```bash
curl http://localhost:4300/api/health
# {"data":{"ok":true,"db":"up"}}
```

---

## Chạy không dùng Docker

**Cần có:** Node.js 20+ và một PostgreSQL đang chạy.

```bash
npm install
cp .env.example .env          # sửa DATABASE_URL nếu cần
npm run db:deploy             # DB mới/trống: cài schema và các CHECK/trigger
npm run db:seed               # nạp dữ liệu mẫu
npm run dev                   # http://localhost:3000
```

DB đã có schema/dữ liệu từ `db push` cần DB OWNER chuẩn bị baseline/upgrade —
không reset hay chạy migration đầu tiên trực tiếp: xem mục **Quy tắc đồng bộ
database** trong
[docs/guides/development-workflow.md](./docs/guides/development-workflow.md).
Seed idempotent (bỏ qua nếu đã có dữ liệu nghiệp vụ). Cài đặt chi tiết và
khắc phục sự cố: [docs/guides/setup.md](./docs/guides/setup.md).

Biến môi trường (xem `.env.example`):

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://gearloop:gearloop@localhost:55433/gearloop` | Chuỗi kết nối PostgreSQL |
| `AUTH_SECRET` | — | Secret Auth.js mã hóa session cookie (≥32 ký tự) |

---

## Kiểm thử và lint

```bash
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm test             # Vitest — tự đọc .env.test; DB gearloop_test phải đã migrate + seed
npm run test:e2e     # Playwright — cần DB gearloop_test đã migrate + seed
npm run db:reset     # xoá sạch + migrate + seed lại
```

Để chuẩn bị database test local và chạy Vitest, xem [docs/guides/setup.md](./docs/guides/setup.md#7-chay-kiem-thu).
Vitest và E2E đều truy vấn PostgreSQL thật — không mock. E2E tự khởi động
Next.js và cần cài browser Chromium một lần bằng `npx playwright install chromium`.
Phạm vi và chiến lược kiểm thử: [docs/testing/test-strategy.md](./docs/testing/test-strategy.md).

---

## Xử lý sự cố

| Triệu chứng | Cách xử lý |
| --- | --- |
| Cổng 4300/55433 bị chiếm | Sửa vế trái trong `docker-compose.yml` rồi chạy lại |
| `PrismaClient`/type lỗi sau khi đổi schema | `npx prisma generate` (restart dev server nếu cần) |
| Test báo không nối được DB | Bật `docker compose up -d db`, kiểm tra `DATABASE_URL` |

Danh sách sự cố đầy đủ: [docs/guides/setup.md](./docs/guides/setup.md).

---

## Tài liệu kỹ thuật

Toàn bộ tài liệu nằm trong `docs/`. Điểm vào chính là
[docs/README.md](./docs/README.md) — mục lục đầy đủ và quy tắc cập nhật.

| Nhóm | Nội dung |
| --- | --- |
| [Yêu cầu sản phẩm](./docs/requirements/product-overview.md) | Phạm vi, vai trò, quy tắc nghiệp vụ, yêu cầu chức năng, mô hình nghiệp vụ |
| [Kiến trúc](./docs/architecture/system-overview.md) | Hiện trạng hệ thống, [thiết kế CSDL](./docs/architecture/database-design.md), [hợp đồng API](./docs/architecture/api-contract.md), [ADR](./docs/architecture/adrs/README.md) |
| [Kế hoạch & user stories](./docs/planning/gearloop_project_plan.md) | Kế hoạch dự án, [backlog](./docs/planning/backlog.md), [lộ trình sprint](./docs/planning/sprints/ROADMAP.md), [13 user stories](./docs/user-stories/README.md) |
| [Hướng dẫn & kiểm thử](./docs/guides/setup.md) | Cài đặt chạy máy, [quy trình phát triển](./docs/guides/development-workflow.md), [chiến lược kiểm thử](./docs/testing/test-strategy.md), [bộ test case](./docs/testing/test-cases.md) |

- [AGENTS.md](./AGENTS.md) — quy ước code cho người + AI agent
