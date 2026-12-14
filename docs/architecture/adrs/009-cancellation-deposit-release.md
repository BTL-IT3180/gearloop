# ADR-009: RELEASE khi từ chối hoặc hủy booking trước PICKED_UP

- **Trạng thái:** Chấp nhận
- **Ngày:** 2026-12-10
- **Liên quan:** [ADR-004](./004-deposit-ledger.md), US-009, E2-F5-T5 (#138)

## Bối cảnh

ADR-004 mô tả dùng `VOID` khi từ chối booking, trong khi AC-009-03/05/07 yêu
cầu ghi `RELEASE` 100% HOLD khi giao dịch bị từ chối hoặc hủy trước khi nhận
thiết bị. Cần phân biệt hoàn cọc cho người thuê với thao tác VOID mà không sửa
ledger append-only hiện có.

## Quyết định

- Các luồng từ chối và hủy booking trước `PICKED_UP` ghi một dòng `RELEASE`
  bằng toàn bộ HOLD còn nguyên, trong cùng transaction với cập nhật booking,
  lịch và các audit/notification liên quan.
- Không ghi bút toán nếu HOLD bằng 0. `appendDepositEntry` và ràng buộc DB tiếp
  tục bảo vệ số dư, tính duy nhất và tính append-only.
- Dòng `VOID` đã ghi trong dữ liệu lịch sử được giữ nguyên. Không dùng `VOID`
  cho các luồng từ chối/hủy mới.
- Quyết định này thay thế riêng phần "VOID lúc từ chối/hủy" của ADR-004; các
  quy tắc ledger Int VND, append-only, eventKey và giới hạn số dư vẫn giữ nguyên.

## Hệ quả

- Sổ cọc và lịch sử giao dịch phản ánh thống nhất hoàn tiền cọc qua `RELEASE`.
- Số dư vẫn được tính bằng `DEPOSIT_HELD - RELEASE - DEDUCT - VOID`; dữ liệu
  lịch sử không cần migration.
- Chính sách voucher và khoản hoàn tiền thuê mô phỏng khi hủy được ghi riêng ở
  [ADR-010](./010-cancellation-compensation.md).
