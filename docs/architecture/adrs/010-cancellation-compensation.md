# ADR-010: Voucher và khoản hoàn tiền thuê khi hủy booking

- **Trạng thái:** Đề xuất triển khai; chờ nhóm và DB OWNER review trước khi merge
- **Ngày:** 2026-12-10
- **Liên quan:** [ADR-009](./009-cancellation-deposit-release.md), Q5, Q6, E-R5, #138

## Bối cảnh

E-R5 yêu cầu Owner hủy booking đã duyệt phải cấp voucher cho Renter và hoàn
100% tiền thuê. Q5 cho phép hoàn tiền thuê 100% khi Renter hủy booking đã duyệt
trên 48 giờ trước giờ nhận. Repo chưa có voucher model, còn điều kiện chi tiết
của voucher chưa được chốt. Sản phẩm chưa có PSP hoặc rental payment ledger.

## Phương án tạm dùng trong nhánh triển khai

- Voucher dành cho Renter bị ảnh hưởng bởi Owner hủy booking đã duyệt: giảm 10%
  cho một yêu cầu thuê kế tiếp, tự áp dụng một lần, không hết hạn. Mức 10% lấy từ
  ví dụ trong mô tả task; giảm giá được làm tròn xuống VND nguyên. Voucher được
  mở lại nếu booking dùng voucher bị từ chối/hủy trước khi nhận thiết bị.
- Khoản hoàn tiền thuê 100% được ghi thành `rentalRefundPolicyVnd` và
  `AuditLog` với `simulated: true`. Đây là số tiền theo chính sách, không phải
  giao dịch chuyển tiền. Phạm vi gồm Owner hủy booking đã duyệt và Renter hủy
  booking đã duyệt trên 48 giờ trước ngày nhận.
- Không thu phí tiền mặt Owner; Q6 đã chốt chỉ ghi strike và voucher.

## Hệ quả

- Cần DB OWNER review schema/migration `RentalVoucher` và các snapshot trên
  `Booking` trước khi merge.
- Trước khi đưa vào sản phẩm, nhóm cần xác nhận người nhận, mức giảm, hạn dùng,
  điều kiện áp dụng và thời điểm tiêu thụ voucher. Nếu nhóm không chấp nhận mặc
  định trên, phải đổi policy và tests trước khi merge.
- Khi có PSP/payment ledger, thay bản ghi mô phỏng bằng quy trình refund thật;
  không được diễn giải `rentalRefundPolicyVnd` là tiền đã hoàn.

## Sửa đổi đề xuất cho US-016 (#314) — chưa áp dụng

Trạng thái ADR **không đổi** ở PR này; chỉ đổi khi P3/Quốc Anh và DB OWNER ký.

- Thay "tự áp dụng một lần, phiếu cũ nhất" bằng: **Renter chọn 0 hoặc 1 phiếu** khi
  gửi yêu cầu thuê (`voucherId` tùy chọn), mặc định không dùng phiếu.
- Giữ nguyên: 10% tiền thuê, làm tròn xuống VND nguyên, không giảm cọc, giảm 0 đ không
  tiêu thụ, dùng một lần, **không hết hạn**, hoàn đúng một lần khi đơn bị từ chối hoặc
  hủy trước `PICKED_UP`, không chuyển nhượng, không tiền mặt (Q6).
- Không đổi schema. Chi tiết:
  [e4-f10-t1-voucher-wallet-contract.md](../../planning/e4-f10-t1-voucher-wallet-contract.md).

## Trạng thái phê duyệt (chờ xác nhận)

Chưa tìm thấy biên bản phê duyệt chính thức trong repository cho các hạng mục dưới
đây; trạng thái ADR giữ nguyên **Đề xuất** cho tới khi có xác nhận chính thức:

| Hạng mục quyết định | Trạng thái hiện tại | Người phê duyệt | Ngày quyết định |
| --- | --- | --- | --- |
| Phê duyệt `ADR-010` (voucher 10% & hoàn tiền thuê mô phỏng khi hủy) | Chờ xác nhận (chưa có biên bản ký duyệt chính thức; tham chiếu `docs/planning/e4-f2-t1-policy-decisions.md` §9) | `[Cần xác nhận người phê duyệt]` | `[Cần xác nhận ngày quyết định]` |
| Cách tính tiền cọc (giá trị thay thế `replacement_value_vnd` vs giá thuê — Q1) | Chờ xác nhận biên bản chính thức (hiện trạng code tính theo `% replacement_value_vnd` theo `docs/planning/backlog.md` §5) | `[Cần xác nhận người phê duyệt]` | `[Cần xác nhận ngày quyết định]` |
