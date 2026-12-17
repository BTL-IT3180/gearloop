# GearLoop #307 (`E4-F7-T6`) · Kiểm kê tệp sinh ra & Quy tắc loại trừ Git / Docker

- **Issue liên quan:** [#307](https://github.com/BTL-IT3180/gearloop/issues/307) (`E4-F7-T6 · Loại tệp sinh ra không cần thiết khỏi Git và Docker`)
- **Mốc đối chiếu ban đầu (`v1.0.0` / `main`):** `b328f68` (362 tệp theo dõi bởi `git ls-files`)
- **Nguyên tắc an toàn:** Không lưu bất kỳ thông tin bí mật hay nội dung bản xuất cơ sở dữ liệu nào trong báo cáo hoặc kho mã.

---

## 1. Bảng đối chiếu tệp theo dõi bởi Git (`git ls-files`) — Trước và Sau

| Danh mục tệp | Trước (`v1.0.0` · `b328f68`) | Sau (`v2` · nhánh `#307`) | Quy tắc `.gitignore` | Quy tắc `.dockerignore` | Ghi chú |
| --- | ---: | ---: | --- | --- | --- |
| `node_modules/` | 0 | 0 | Loại (`node_modules/`) | Loại (`node_modules`) | Không tìm thấy trong `git ls-files`. |
| `dist/` | 0 | 0 | Đã bổ sung (`dist/`) | Đã bổ sung (`dist`) | Không tìm thấy; bổ sung phòng ngừa. |
| `target/` | 0 | 0 | Đã bổ sung (`target/`) | Đã bổ sung (`target`) | Không tìm thấy; bổ sung phòng ngừa. |
| `*.class` | 0 | 0 | Đã bổ sung (`*.class`) | Đã bổ sung (`*.class`) | Không tìm thấy; bổ sung phòng ngừa. |
| `.next/` & `out/` | 0 | 0 | Loại (`.next/`, `out/`, `*.tsbuildinfo`) | Loại (`.next`, `out`, `*.tsbuildinfo`) | Đã bổ sung `out` và `*.tsbuildinfo` vào `.dockerignore`. |
| Tệp tải lên (`.uploads/`) | 0 | 0 | Loại (`.uploads/`) | Loại (`.uploads`) | Không tìm thấy trong Git. |
| Báo cáo độ bao phủ (`coverage/`) | 0 | 0 | Loại (`coverage/`) | Loại (`coverage`) | Không tìm thấy trong Git. |
| Báo cáo test (`playwright-report/`, `test-results/`) | 0 | 0 | Loại | Loại | Không tìm thấy trong Git. |
| Nhật ký (`*.log`) | 0 | 0 | Loại (`*.log`) | Loại (`*.log`) | Không tìm thấy trong Git. |
| Tệp `.env` thật (trừ `.env.example`) | 0 | 0 | Loại (`.env`, `.env.*`, `!.env.example`, `.env.test`) | Loại (`.env`, `.env.*`) | Chỉ theo dõi `.env.example` (không chứa secret thật). |
| Bản sao lưu DB (`gearloop-backup.sql`, `*.sql` ngoài migration) | 0 (nhưng **chưa bị chặn**) | 0 (**đã bị chặn**) | Đã bổ sung `gearloop-backup.sql`, `*.sql`, `!prisma/migrations/**/*.sql` | Đã bổ sung `gearloop-backup.sql`, `*.sql`, `!prisma/migrations/**/*.sql` | Khắc phục lỗ hổng R1 về `./gearloop-backup.sql` hướng dẫn trong `docs/guides/setup.md`. |
| Tệp SQL migration (`prisma/migrations/**/*.sql`) | **7** | **7** | **Giữ nguyên** (`!prisma/migrations/**/*.sql`) | **Giữ nguyên** (`!prisma/migrations/**/*.sql`) | Giữ đầy đủ toàn bộ lịch sử SQL migration. |

---

## 2. Chênh lệch `v2` so với kiểm kê ban đầu & Xác minh

- **Số tệp sinh ra bị xóa khỏi Git:** `0` tệp (kho mã tại `v1.0.0` không theo dõi sẵn artifact sinh ra hay `.env` thật; không có file mã nguồn hay SQL migration nào bị xóa).
- **Cải thiện quy tắc phòng ngừa Git & Docker:**
  - Loại triệt để `gearloop-backup.sql` và các tệp `.sql` sao lưu cục bộ khỏi cả `.gitignore` và `.dockerignore`, đồng thời bảo toàn 100% các tệp `prisma/migrations/**/*.sql`.
  - Đồng bộ thêm `dist`, `target`, `*.class`, `out`, `*.tsbuildinfo` giữa `.gitignore` và `.dockerignore`.
- **Xác minh bằng `git check-ignore -v`:**
  - `gearloop-backup.sql` → khớp `.gitignore` (bị chặn).
  - `prisma/migrations/20261101000000_booking_calendar_ledger_integrity/migration.sql` → khớp `!prisma/migrations/**/*.sql` (được giữ nguyên).
  - `.env` → bị chặn; `.env.example` → được giữ nguyên.
- **Kiểm tra lộ bí mật:** Không phát hiện secret, token hay nội dung bản xuất cơ sở dữ liệu trong 362 tệp được theo dõi.
