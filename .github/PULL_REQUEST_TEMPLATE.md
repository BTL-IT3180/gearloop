## 1. Mô tả thay đổi & Truy vết

- **Issue liên quan:** Closes #<!-- số issue --> (URL: https://github.com/BTL-IT3180/gearloop/issues/<!-- số issue -->)
- **Tên nhánh:** `<!-- feat/<issue#>-slug | fix/<issue#>-slug | docs/<issue#>-slug | chore/<issue#>-slug -->`
- **Kích thước diff:** `+<!-- số dòng thêm --> / -<!-- số dòng xóa -->` *(mục tiêu ≤ 300 dòng thay đổi)*
  - **Giải trình nếu > 300 dòng:** <!-- Nêu rõ lý do không thể tách nhỏ hơn hoặc liệt kê PR con; để "Không áp dụng" nếu ≤ 300 dòng -->

**Mục tiêu:**
<!-- Thay đổi này giải quyết vấn đề gì? -->

**Các thay đổi chính:**
- 

## 2. Phạm vi thay đổi

**Files đã chạm và lý do:**
- 

**Acceptance criteria đã đáp ứng:**
- [ ] 
- [ ] 

## 3. Sử dụng AI & Đồng tác giả

- **Có sử dụng AI hỗ trợ không?** `<!-- Có / Không -->`
  - **Công cụ & phạm vi hỗ trợ:** <!-- VD: hỗ trợ đọc code, viết test, soạn tài liệu; hoặc "Không áp dụng" -->
  - **Xác nhận trách nhiệm:** <!-- Tôi đã tự kiểm tra toàn bộ code/test/tài liệu trong PR và chịu trách nhiệm cho mọi thay đổi gửi lên -->
- **Đồng tác giả thực tế (`Co-authored-by`):**
  - <!-- Chỉ ghi những người thực sự cùng triển khai PR này, kèm `Co-authored-by: Tên <email>` nếu có; ghi "Không có" nếu làm độc lập. Không gộp công việc không liên quan của nhiều tác giả vào cùng một PR. -->

## 4. Kiểm thử & Bằng chứng

**Các lệnh đã chạy và kết quả thực tế:**
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run test:e2e` *(khi thay đổi luồng giao diện, API hoặc hành trình người dùng)*

**Kiểm thử bổ sung / bằng chứng:**
<!-- Ghi rõ bộ test đã chạy, kết quả thực tế, hoặc ảnh/video minh họa (đã che dữ liệu nhạy cảm). Với bugfix, nêu test tái hiện lỗi trước khi sửa và kết quả đạt sau khi sửa. -->

**Kiểm tra chưa thực hiện và lý do:**
<!-- Ghi rõ nếu có; không đánh dấu xanh khi chưa chạy và xác minh kết quả. -->

## 5. Checklist tự rà soát trước khi yêu cầu review

**Phạm vi, Git & Quy trình (#275):**
- [ ] Tuân thủ `1 issue = 1 branch = 1 PR`; tên nhánh có số issue và mô tả PR có link + `Closes #<issue>`.
- [ ] Thay đổi tập trung đúng phạm vi acceptance criteria, không gộp việc không liên quan của tác giả khác; kích thước PR ≤ 300 dòng diff (hoặc đã giải trình ở mục 1).
- [ ] Đã tự review toàn bộ diff; không có `TODO`, stub, placeholder, dữ liệu giả hoặc `any` chưa được chấp thuận.
- [ ] Đã khai báo trung thực việc sử dụng AI và đúng danh sách đồng tác giả (nếu có).

**Kiến trúc, Bảo mật & Toàn vẹn dữ liệu (từ rà soát v1):**
- [ ] Đã kiểm tra validation đầu vào ở server, phân quyền theo role, **quyền sở hữu tài nguyên (chống IDOR)** và trạng thái `isActive` khi xử lý nghiệp vụ nhạy cảm.
- [ ] Chuyển trạng thái (state machine), điều kiện khóa/chặn và giao dịch tương tranh (transaction / lock) nhất quán giữa các service và repository, không dùng enum chết hoặc bỏ sót ca biên.
- [ ] Không tạo mới entity, field, dependency hoặc sửa schema/CI ngoài phạm vi đã được phê duyệt.

**Kiểm thử, Đồng bộ tài liệu & Vệ sinh repo (từ rà soát v1):**
- [ ] Không dùng mock để che hành vi nghiệp vụ cốt lõi trong integration/E2E test và không âm thầm bỏ qua (`skip`) test khi thiếu điều kiện chạy.
- [ ] Nếu thay đổi hành vi, API, schema, cấu hình cổng/môi trường hoặc UI: đã cập nhật đồng bộ tài liệu liên quan (`README.md`, `api-contract.md`, `database-design.md`, ADR, sơ đồ UML/ERD, wireframe) để tránh lệch code ↔ docs.
- [ ] Không lọt secret, file rác, dump dữ liệu hoặc tệp sinh ra (`.env`, `.uploads/`, `*.sql`, v.v.) vào Git và Docker build context (`.gitignore`, `.dockerignore`).

## 6. Rà soát độc lập, QA & Điều kiện hợp nhất (Squash Merge)

<!-- Người review ghi cụ thể nội dung đã kiểm tra, vấn đề phát hiện (nếu có) và xác nhận sau khi tác giả đã sửa. Tác giả không tự phê duyệt; nếu người dự kiến review có tham gia triển khai, chuyển cho cặp không tham gia kiểm tra thay. -->

- **Người rà soát độc lập:** `@<!-- github-username -->`
- **Nội dung đã kiểm tra & góp ý / sửa theo góp ý:** <!-- Ghi tóm tắt hoặc "Không có góp ý cần sửa" -->
- **Kết quả QA (nếu áp dụng):** <!-- Đạt / Chưa áp dụng + link bằng chứng -->
- **Điều kiện trước khi Squash Merge:**
  - [ ] Đã xử lý hết góp ý review và có phê duyệt độc lập **sau lần sửa cuối cùng**.
  - [ ] Bộ kiểm tra tự động CI `verify` (`unit` + `e2e`) đã xanh trên commit mới nhất.
  - [ ] Đã sẵn sàng liên kết SHA commit sau khi gộp với lần chuyển trạng thái tương ứng trên Project Board.
