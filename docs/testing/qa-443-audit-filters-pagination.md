# Kiểm chứng #443 — Bộ lọc và phân trang nhật ký

1. **Mục tiêu:** ngày, hành động, đối tượng, phạm vi và từ khóa lọc thật toàn bộ nhật ký; tra được bản ghi cũ hơn 100 dòng và CSV dùng cùng bộ lọc. Base: `2dc4131` (đã gồm #453, #462, #463).
2. **File thay đổi:** `AdminAuditLogViewer.tsx` tải lại khi đổi bộ lọc, xử lý chờ/lỗi và chuyển trang; trang `admin/audit-logs/page.tsx` đọc 101 dòng để xác định trang sau; API đọc, `validation/admin-audit.ts`, service/repository audit thêm bộ lọc và cursor `(createdAt,id)`; `lib/admin-audit.ts` giữ chung nhãn hành động/phạm vi; service CSV dùng cùng điều kiện. Test: `admin-audit-pagination.test.ts`, `admin-item-and-audit-routes.test.ts`, `admin-audit-export.service.test.ts`, `e2e/admin-audit-filters.spec.ts`. Contract: `docs/architecture/api-contract.md`. Không đổi schema, migration hay API ghi log.
3. **Kiểm thử thực tế (21/12/2026):**
   - `npm run lint`, `npm run typecheck`, `npm run build`: đạt.
   - `npm test`: **64 suite / 764 test đạt**, PostgreSQL 16.16 riêng đã migrate đủ 13 migration và seed. Database local dùng collation ICU để hỗ trợ so sánh chữ hoa/thường tiếng Việt.
   - Lượt Vitest đầu: 753 test đạt, một suite bị timeout khi tải module; chạy riêng suite bàn giao đạt 9/9, chạy lại toàn bộ đạt 764/764 như trên.
   - `npm run test:e2e -- e2e/admin-audit-filters.spec.ts --workers=1`: **2/2 đạt**, Chromium trên bản production build, viewport 390×900 và 1440×900. Có kiểm tra tìm kiếm, menu tài khoản/drawer, điều hướng về trang chủ và không tràn ngang.
4. **Acceptance criteria:** ngày/hành động làm đổi danh sách; 105 dòng cùng thời điểm đi được qua hai trang (100 + 5), không trùng ID; toàn bộ ID khớp CSV; đổi bộ lọc quay về trang đầu; khoảng ngày sai hiện lỗi và không hiển thị kết quả cũ. Đều đã kiểm chứng bằng test DB và trình duyệt thật. Có ảnh cùng bộ lọc trước/sau dưới đây.
5. **Giới hạn:** chưa chạy toàn bộ bộ E2E của repo tại local; chờ CI và review độc lập trước merge. Danh sách phân trang 100 dòng, CSV xuất mọi trang. Ngày lọc giữ quy ước UTC của contract CSV và có chú thích trên giao diện.
6. **Điểm cần quyết định:** không có thay đổi nghiệp vụ/schema cần quyết định; người review xác nhận độc lập theo quy trình nhóm.

Ảnh trước lấy từ `main@2dc4131`; E2E xác nhận danh sách trước/sau khi nhập bộ lọc trên bản này giữ nguyên. Ảnh sau dùng đúng ngày và mã hành động tương ứng trên bản sửa. Để tái tạo cả ảnh đối chứng, chạy main ở một cổng khác với cùng DB/secret xác thực và đặt `AUDIT_BASELINE_URL` khi chạy spec; không đặt biến này thì spec vẫn kiểm tra đầy đủ bản sửa.

| Kích thước | Trước | Sau |
| --- | --- | --- |
| Mobile 390px | [Ảnh trước](evidence/443/before-390.png) | [Ảnh sau](evidence/443/after-390.png) |
| Desktop 1440px | [Ảnh trước](evidence/443/before-1440.png) | [Ảnh sau](evidence/443/after-1440.png) |
