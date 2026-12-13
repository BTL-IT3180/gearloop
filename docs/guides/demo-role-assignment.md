# Bảng Phân vai Trình chiếu & Điểm dừng Demo Sprint 3 (#171)

| Cảnh | Luồng nghiệp vụ | Người điều khiển | Điểm dừng quan trọng trên màn hình |
| :--- | :--- | :--- | :--- |
| Cảnh 1 | Nhận thiết bị (`US-010`) | Renter (`an@gearloop.local`) | Dừng tại trạng thái `PICKED_UP` sau khi điền checklist & ảnh minh chứng |
| Cảnh 2 | Trả thiết bị (`US-011`) | Owner (`mai@gearloop.local`) | Dừng tại trạng thái `RETURNED`, chỉ rõ thông báo `NTF-008` & mốc 48h |
| Cảnh 3 | Phân xử tranh chấp (`US-012`) | Admin (`admin@gearloop.local`) | Dừng tại bảng `deposit_ledgers` chứng minh cọc `HOLD` được tất toán |
| Cảnh 4 | Quản trị & Audit (`US-013`) | Admin (`admin@gearloop.local`) | Dừng tại `audit_logs` hiển thị đủ `admin_id`, thời điểm và lý do |