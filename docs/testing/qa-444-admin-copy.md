# Kiểm chứng #444 — Câu chữ trên màn quản trị

## Phạm vi

- Quản lý tin đăng và người dùng dùng câu tiếng Việt để giải thích vì sao thao tác bị chặn, lý do được lưu ở đâu và ai nhận thông báo.
- Nhật ký kiểm toán hiển thị tên đối tượng, hành động và trạng thái bằng tiếng Việt. Bộ lọc nhận nhãn hành động và chuyển sang giá trị truy vấn hiện có. Danh sách và CSV vẫn dùng chung điều kiện lọc của #443.
- Menu Admin dùng “Danh mục & Việc cần kiểm tra” và “Nhật ký kiểm toán” theo bảng thuật ngữ. Mục danh mục vẫn được đánh dấu là sắp ra mắt. Thống kê thiết bị hiển thị “Không có dữ liệu” khi chưa có số liệu.

## Rà soát chuỗi hiển thị

Lệnh `rg -n 'ERR-|NTF-|AuditLog|append-only|DamageClaim|Checklist|N/A' src/features/admin src/components/layout/nav-items.ts` còn các tham chiếu nội bộ sau:

- `AdminItemManagement.tsx` so sánh `ERR-USR-020` và `ERR-SYS-002` để quyết định tải lại danh sách.
- `AdminUserManagement.tsx` so sánh `ERR-USR-024` và `ERR-SYS-002` để quyết định tải lại danh sách.
- `moderation-copy.ts` dùng biểu thức `ERR-` để bỏ hậu tố mã lỗi khỏi câu hiển thị.
- `AdminAuditLogViewer.tsx` dùng `AdminAuditLogView` và `AdminAuditLogViewer` làm tên kiểu/thành phần. `DamageClaim` là khóa tra nhãn và giá trị lọc của API. Các bài E2E dùng mã API để xác minh hợp đồng và kiểm tra giao diện không hiện mã thông báo.

## Kiểm thử tại máy phát triển

- ESLint, TypeScript và build Next.js đều đạt. Các lệnh chạy trực tiếp bằng CLI tương ứng với script trong `package.json`.
- Vitest đạt 764/764 test trong 64 suite trên PostgreSQL 16, áp dụng đủ 13 migration và seed dữ liệu mẫu. Sau khi hoàn thiện nhãn bàn giao, chạy lại 14 test của bộ lọc, phân trang và xuất CSV, tất cả đều đạt.
- Playwright trên Edge đạt 13 ca thuộc các nhóm có liên quan. Đã kiểm tra khóa và mở khóa người dùng, ẩn và bỏ ẩn tin đăng trên màn hình 390px và 1440px, cùng điều hướng theo vai trò, trạng thái thiếu số liệu và bộ lọc nhật ký. Hai ca nhật ký đạt khi chạy lại sau khi chờ phản hồi tải danh sách ban đầu. Các ca này đi qua 105 bản ghi, đối chiếu kết quả với CSV và lọc được bằng nhãn tiếng Việt.
- CI toàn bộ và nghiệm thu chéo của cặp P3 vẫn chờ trên GitHub.

## Ảnh trước và sau

Ảnh trước dùng `c51f8f9` từ PR #469. Hai phiên bản dùng cùng bộ dữ liệu mẫu trên PostgreSQL local. Ảnh màn quản trị chụp ở 1440 × 1100 và ảnh menu chụp ở 390 × 900.

| Màn hình | Trước | Sau |
| --- | --- | --- |
| Nhật ký kiểm toán | [Ảnh trước](evidence/444/before-audit.png) | [Ảnh sau](evidence/444/after-audit.png) |
| Quản lý tin đăng | [Ảnh trước](evidence/444/before-items.png) | [Ảnh sau](evidence/444/after-items.png) |
| Quản lý người dùng | [Ảnh trước](evidence/444/before-users.png) | [Ảnh sau](evidence/444/after-users.png) |
| Menu Admin trên điện thoại | [Ảnh trước](evidence/444/before-navigation.png) | [Ảnh sau](evidence/444/after-navigation.png) |
