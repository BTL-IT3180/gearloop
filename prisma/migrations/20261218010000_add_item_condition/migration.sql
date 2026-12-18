-- E4-F4-T2 (#288): Tách riêng trường tình trạng thiết bị (condition) khỏi mô tả (description).
-- Cột nullable ở tầng DB để tương thích dữ liệu/fixture lịch sử; ứng dụng bắt buộc không rỗng khi tạo/sửa tin.
ALTER TABLE "Item" ADD COLUMN "condition" TEXT;
