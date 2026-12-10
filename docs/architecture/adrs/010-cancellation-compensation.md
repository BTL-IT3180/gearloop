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
