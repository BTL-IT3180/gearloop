# GearLoop v2 · Kịch bản quay demo và phiếu xác nhận (#334)

**Trạng thái: kịch bản để tập, chưa quay và chưa ký nghiệm thu.** Gắn với [#334](https://github.com/BTL-IT3180/gearloop/issues/334), không thay bảng kiểm [#331](https://github.com/BTL-IT3180/gearloop/issues/331) hoặc nhật ký môi trường sạch [#333](https://github.com/BTL-IT3180/gearloop/issues/333). Mục tiêu thời lượng **7 phút 15 giây**, là đề xuất để nhóm tập; nếu giảng viên có giới hạn khác, rút lời dẫn và phần chuyển cảnh, không bỏ tính năng hay bằng chứng.

## 1. Tổng duyệt trước khi bấm quay

- Hiếu điều phối theo issue; Đạt và Bảo chuẩn bị dữ liệu có thể đặt lại. Vai xuất hiện: Khách chưa đăng nhập, Người thuê A/B, Chủ thiết bị và Admin. Người nói, người quay và người thao tác là phân vai tập dượt, không thay vai trò người xác nhận độc lập.
- Mở trước các hồ sơ trình duyệt riêng có nhãn GUEST, RENTER-A, RENTER-B, OWNER, ADMIN. Đăng nhập bằng tài khoản demo trước nếu cần; không ghi màn hình nhập mật khẩu, mã phiên, tab cá nhân hay dữ liệu người thật. Mở đầu quay hiển thị vai hiện tại và 7 ký tự đầu của SHA đã ghi ở [#332](https://github.com/BTL-IT3180/gearloop/issues/332).
- Chủ đồ và người thuê A/B là tài khoản giả, không dùng chung cookie. Ngày thuê ghi theo ISO và còn ở tương lai tại lúc quay. Chuẩn bị các mã mẫu khác nhau cho từng cảnh để thao tác cảnh trước không thay kết quả cảnh sau.
- Trước buổi quay chính: đủ 5 tính năng đã tích hợp trên cùng SHA, mở thử từng màn hình, xác thực các fixture bên dưới, đối chiếu bảng kiểm #331 và xác minh sạch #333. Nếu chức năng chưa có hoặc thao tác không đạt, ghi điểm chặn và dừng nghiệm thu; không thay bằng ảnh mock hoặc lấy cảnh từ SHA khác.

## 2. Kịch bản 7:15

| Mốc | Vai và tính năng | Thao tác trên bản thật | Điều phải nhìn thấy, lời dẫn ngắn |
|---|---|---|---|
| 0:00–0:25 | Khách · mở đầu | Mở tìm kiếm khi chưa đăng nhập. Quay SHA của bản ứng viên và chuyển sang hồ sơ Người thuê A. | “Đây là dữ liệu thử trên một bản duy nhất. Mình sẽ đi từ tìm thiết bị đến quản trị.” |
| 0:25–1:45 | Người thuê A → Chủ thiết bị → Người thuê A · **US-014 Cảnh báo tìm kiếm** | A tìm từ khóa riêng của A-01, chọn ngày hợp lệ dù chưa có kết quả, tự tích đồng ý rồi lưu. Chủ thiết bị xuất bản tin đúng từ khóa và rảnh đủ ngày. Quay lại hộp thông báo của A, mở đúng tin. Hủy cảnh báo; nếu đủ thời gian, kích hoạt bằng tin phù hợp thứ hai để xác nhận không gửi mới. | Chỉ một NTF-014 cho thiết bị đã xuất bản; cảnh báo không giữ lịch. Sau hủy, cảnh báo biến mất, thông báo cũ vẫn còn. Nếu thời lượng không đủ cho tin thứ hai, quay bổ sung trên cùng SHA và nối vào nhật ký kiểm thử, không nói đã quan sát điều chưa quay. |
| 1:45–2:55 | Người thuê A · **US-016 Ví và dùng voucher** | Mở ví, đối chiếu phiếu sẵn dùng. Dùng thiết bị riêng V-01 để thử một lượt không chọn phiếu (xem giá), rồi chủ động chọn và gửi yêu cầu. So hai số thu, cọc và trạng thái phiếu. | “Voucher là tùy chọn: tiền thuê giảm khi chọn, tiền cọc không đổi.” Không khẳng định đã hoàn phiếu nếu chưa thử hủy/từ chối riêng. |
| 2:55–4:05 | Người thuê B → Chủ thiết bị · **US-015 Đánh giá hai chiều** | Dùng lượt R-01 đã CLOSED hoặc RESOLVED, số dư cọc bằng 0, không còn khiếu nại mở, hai bên chưa đánh giá. B gửi nhận xét thử, Chủ thiết bị gửi ở phiên riêng; đối chiếu số lượt/điểm tổng hợp do giao diện cung cấp. | Hai vai đánh giá đúng đối phương sau khi quyết toán; lần thứ hai của cùng một bên không được tạo đánh giá trùng. Không trình chiếu danh tính/nhận xét riêng qua màn hình tổng hợp. |
| 4:05–5:05 | Chủ thiết bị · **US-017 Thống kê sử dụng** | Mở thống kê cho O-01 trong khoảng mẫu, đọc 2 BOOKED, 2 FREE, 1 BLOCKED; đối chiếu với lịch đã chuẩn bị. Nếu còn thời gian, mở món chỉ bảo trì để thấy N/A. | “2 ngày đã đặt chia cho 4 ngày có thể thuê bằng 50%; ngày bảo trì không nằm trong mẫu số.” |
| 5:05–6:35 | Admin · **US-018 Xuất nhật ký CSV** | Ở nhật ký kiểm toán, chọn ngày, hành động và đối tượng của X-01; tải CSV, đối chiếu với danh sách dòng khớp đã chuẩn bị. Mở tệp trong trình xem văn bản, kiểm tra số cột theo hợp đồng đã duyệt, không có dữ liệu thô/định danh. | “Tệp chỉ chứa đúng các bản ghi phù hợp bộ lọc.” Không đổi bộ lọc giữa lúc hiển thị và lúc tải. Nếu xuất lệch bộ lọc, lưu bằng chứng và dừng, không làm giả kết quả. |
| 6:35–7:15 | Điều phối | Mở bảng kiểm #331 và chỉ liên kết đến năm nhóm nhật ký. Hiện SHA, kết luận và đầu mối xác nhận của các mục đã kiểm tra. | “Video chứng minh thao tác thật. Phán quyết nghiệm thu dựa trên kiểm tra độc lập và nhật ký cùng SHA, không chỉ dựa vào video.” |

### Dữ liệu chuẩn bị, đặt lại và điểm dừng

| Mã | Trạng thái đầu buổi | Phép kiểm trước lần quay lại |
|---|---|---|
| A-01 | Từ khóa thử chưa có kết quả; người thuê chưa lưu; hai tin của Chủ có lịch rảnh đủ khoảng nhưng chưa xuất bản | Sau khi dựng lại, hộp thư không có NTF-014 ứng với từ khóa; form đồng ý ban đầu chưa tích |
| V-01 | Một voucher khả dụng, một tin khác A-01 có lịch FREE và chính sách cọc rõ | Phiếu về khả dụng; giá trước giảm và tiền cọc mẫu khớp; không còn đơn chiếm ngày từ lần quay trước |
| R-01 | Lượt khác V-01, đã quyết toán, không claim mở và chưa có đánh giá của hai bên | Mỗi bên đủ điều kiện đánh giá một lần; đối chiếu đúng lượt thuê và vai |
| O-01 | 2 BOOKED, 2 FREE, 1 BLOCKED trong khoảng lọc; nếu cần thêm món chỉ BLOCKED | Mẫu số đúng 4, kết quả 50%; mẫu số 0 hiển thị N/A |
| X-01 | Có nhật ký giả khớp và không khớp ngay hai đầu khoảng ngày, theo remap mã sự cố của buổi quay | Đếm trước số dòng phải xuất và bộ cột; tệp cũ của lượt trước không nằm trong thư mục để mở nhầm |

Chỉ dùng PostgreSQL 16 và máy chạy **riêng cho demo**. Nếu cần dựng lại: dùng bản sao dữ liệu giả đã kiểm tra, hoặc môi trường demo mới, chạy migration trước seed theo [hướng dẫn setup](./setup.md), rồi nạp lại bảng mẫu trên cùng SHA. Không reset DB dùng chung/production, không commit bản sao lưu. Đạt/Bảo ghi rõ thao tác và người xác minh trạng thái ban đầu; kiểm lại sau khi đặt lại. Nếu có khác biệt về dữ liệu, nguồn hoặc khôi phục thất bại, dừng và để #333 xử lý, không ký #334.

## 3. Mẫu bàn giao trên issue phát hành

- SHA đầy đủ theo #332: **chưa chốt**; liên kết #331 (bảng kiểm): ___; #333 (môi trường sạch): ___.
- Video đã che dữ liệu (URL có quyền truy cập phù hợp): ___; độ dài thực tế: ___; danh sách mốc thực tế: A-01 ___ / V-01 ___ / R-01 ___ / O-01 ___ / X-01 ___.
- Từng dòng ghi **cùng SHA**, thời điểm UTC+7, kết luận, người xác nhận độc lập và lý do nếu có bỏ qua/chạy lại. Không điền trước họ tên hoặc “đạt”.

| Nhóm bằng chứng | Link lần chạy hoặc tệp đã che | SHA / thời điểm | Người xác nhận độc lập | Kết luận |
|---|---|---|---|---|
| Unit | ___ | ___ | ___ | Chưa xác nhận |
| E2E | ___ | ___ | ___ | Chưa xác nhận |
| Verify | ___ | ___ | ___ | Chưa xác nhận |
| Đóng gói ứng dụng và chạy bản đóng gói | ___ | ___ | ___ | Chưa xác nhận |
| Khôi phục dữ liệu và dùng lại bản tương thích | ___ | ___ | ___ | Chưa xác nhận |

**Quyết định:** giữ #334 mở nếu thiếu link, có SHA không khớp, kết quả bị bỏ qua/chạy lại chưa giải thích, còn lỗi chặn hoặc thiếu người độc lập. Người triển khai không tự ký phần mình làm. Khi SHA đổi, bỏ kết luận cũ, xác minh lại #333/#334 và quay lại cảnh liên quan trên SHA mới; không cho #335 phát hành khi chưa đạt.
