# GearLoop #272 · Đối chiếu đóng góp Git v1

Mốc chụp: **17/12/2026 10:58 UTC+7**. Main: [b328f68](https://github.com/BTL-IT3180/gearloop/commit/b328f68c13f1e7329584894eac14306649b0fc74). Tag v1.0.0 và nhánh release/v1.0.0: b328f68.
Phạm vi: 83 refs được liệt kê trong snapshot-272.json; 80 PR công khai; nguồn yêu cầu [#272](https://github.com/BTL-IT3180/gearloop/issues/272).

| Chỉ số | Số commit |
| --- | --- |
| Gốc, toàn bộ refs, duy nhất theo SHA | 175 |
| Có trên main | 59 |
| Chỉ ngoài main (gốc) | 116 |
| Ngoài main: diff tổng PR trùng squash | 80 |
| Ngoài main: patch đơn trùng main | 0 |
| Ngoài main còn sau loại trùng xác minh được | 36 |

Không cộng gộp hai bảng gốc và đối chiếu. Số liệu không phải điểm đóng góp cá nhân.
Danh tính Git không xuất ra báo cáo. Bản này chưa gộp danh tính: không có .mailmap đã được các thành viên xác nhận.
AI hỗ trợ soạn trình phân tích và báo cáo #272. Chưa có căn cứ phân loại mức AI hỗ trợ theo từng commit khác; bot nhận diện rõ được tách riêng.
Diff PR được coi là trùng khi patch-id ổn định so khớp với diff của commit gộp trên SHA main, hoặc patch đơn trùng một commit trên main. Không khớp thì giữ lại, không suy đoán.
GitHub ghi đã gộp nhưng chưa thấy commit gộp trên SHA main: #235.
Diff tổng chưa xác minh khớp: không.
Số dòng chính loại nhị phân và bốn nhóm tệp đặc biệt bên dưới; một commit sửa nhiều nhóm có thể xuất hiện ở nhiều dòng theo tuần.
Ngày/tuần ISO là theo ngày tác giả. Đổi tên dùng Git -M. Phân lớp thông điệp: rõ nếu có tiền tố kiểu Conventional Commits và mô tả ≥5 từ, còn lại ≥3 từ là nhận ra, dưới ngưỡng là mơ hồ. Đây là quy tắc sàng lọc.

## 1. Tổng theo bí danh Git

| Phạm vi | Mã | Xác minh | Commit | + | − | Ròng | Tệp | Nhị phân | Đầu | Cuối | Khoảng ngày | Tuần | Đổi tên | Rõ | Nhận ra | Mơ hồ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gốc · main | G02 | unknown | 3 | 540 | 150 | 390 | 9 | 0 | 2026-10-31 | 2026-12-14 | 44 | 3 | 0 | 2 | 1 | 0 |
| Gốc · main | G03 | unknown | 4 | 525 | 199 | 326 | 21 | 0 | 2026-12-14 | 2026-12-14 | 0 | 1 | 0 | 4 | 0 | 0 |
| Gốc · main | G05 | unknown | 4 | 10800 | 2363 | 8437 | 175 | 16 | 2026-11-12 | 2026-12-14 | 32 | 3 | 14 | 3 | 1 | 0 |
| Gốc · main | G06 | unknown | 17 | 2796 | 98 | 2698 | 48 | 0 | 2026-10-26 | 2026-11-17 | 22 | 2 | 0 | 17 | 0 | 0 |
| Gốc · main | G09 | unknown | 1 | 2913 | 12 | 2901 | 18 | 0 | 2026-12-01 | 2026-12-01 | 0 | 1 | 0 | 1 | 0 | 0 |
| Gốc · main | G10 | unknown | 4 | 9218 | 39 | 9179 | 84 | 0 | 2026-11-30 | 2026-12-14 | 14 | 3 | 0 | 3 | 1 | 0 |
| Gốc · main | G13 | unknown | 15 | 9088 | 677 | 8411 | 120 | 8 | 2026-11-01 | 2026-12-14 | 43 | 7 | 0 | 14 | 1 | 0 |
| Gốc · main | G14 | unknown | 5 | 2031 | 168 | 1863 | 47 | 0 | 2026-11-30 | 2026-12-14 | 14 | 3 | 0 | 5 | 0 | 0 |
| Gốc · main | G15 | unknown | 6 | 1735 | 203 | 1532 | 60 | 0 | 2026-11-11 | 2026-12-14 | 33 | 4 | 0 | 3 | 3 | 0 |
| Gốc · ngoài main | G01 | Codex | 10 | 1996 | 111 | 1885 | 44 | 0 | 2026-11-27 | 2026-12-10 | 13 | 3 | 0 | 10 | 0 | 0 |
| Gốc · ngoài main | G02 | unknown | 6 | 493 | 123 | 370 | 6 | 0 | 2026-10-28 | 2026-11-01 | 4 | 1 | 0 | 2 | 4 | 0 |
| Gốc · ngoài main | G03 | unknown | 7 | 525 | 199 | 326 | 21 | 0 | 2026-12-14 | 2026-12-14 | 0 | 1 | 0 | 7 | 0 | 0 |
| Gốc · ngoài main | G04 | unknown | 1 | 50 | 27 | 23 | 4 | 0 | 2026-12-14 | 2026-12-14 | 0 | 1 | 0 | 1 | 0 | 0 |
| Gốc · ngoài main | G06 | unknown | 12 | 9334 | 2601 | 6733 | 145 | 0 | 2026-11-12 | 2026-12-14 | 32 | 4 | 14 | 12 | 0 | 0 |
| Gốc · ngoài main | G07 | unknown | 7 | 2195 | 277 | 1918 | 58 | 0 | 2026-11-09 | 2026-12-14 | 35 | 4 | 0 | 4 | 3 | 0 |
| Gốc · ngoài main | G08 | unknown | 2 | 1014 | 98 | 916 | 29 | 0 | 2026-12-14 | 2026-12-14 | 0 | 1 | 0 | 2 | 0 | 0 |
| Gốc · ngoài main | G11 | unknown | 8 | 11146 | 185 | 10961 | 111 | 0 | 2026-11-15 | 2026-12-14 | 29 | 4 | 0 | 8 | 0 | 0 |
| Gốc · ngoài main | G12 | Dependabot | 28 | 28 | 28 | 0 | 3 | 0 | 2026-10-26 | 2026-12-14 | 49 | 6 | 0 | 28 | 0 | 0 |
| Gốc · ngoài main | G13 | unknown | 32 | 13046 | 1073 | 11973 | 155 | 24 | 2026-10-29 | 2026-12-14 | 46 | 7 | 0 | 31 | 1 | 0 |
| Gốc · ngoài main | G14 | unknown | 2 | 108 | 12 | 96 | 5 | 0 | 2026-12-13 | 2026-12-14 | 1 | 2 | 0 | 2 | 0 | 0 |
| Gốc · ngoài main | G16 | unknown | 1 | 620 | 0 | 620 | 7 | 0 | 2026-11-30 | 2026-11-30 | 0 | 1 | 0 | 0 | 0 | 1 |
| Đối chiếu · main | G02 | unknown | 3 | 540 | 150 | 390 | 9 | 0 | 2026-10-31 | 2026-12-14 | 44 | 3 | 0 | 2 | 1 | 0 |
| Đối chiếu · main | G03 | unknown | 4 | 525 | 199 | 326 | 21 | 0 | 2026-12-14 | 2026-12-14 | 0 | 1 | 0 | 4 | 0 | 0 |
| Đối chiếu · main | G05 | unknown | 4 | 10800 | 2363 | 8437 | 175 | 16 | 2026-11-12 | 2026-12-14 | 32 | 3 | 14 | 3 | 1 | 0 |
| Đối chiếu · main | G06 | unknown | 17 | 2796 | 98 | 2698 | 48 | 0 | 2026-10-26 | 2026-11-17 | 22 | 2 | 0 | 17 | 0 | 0 |
| Đối chiếu · main | G09 | unknown | 1 | 2913 | 12 | 2901 | 18 | 0 | 2026-12-01 | 2026-12-01 | 0 | 1 | 0 | 1 | 0 | 0 |
| Đối chiếu · main | G10 | unknown | 4 | 9218 | 39 | 9179 | 84 | 0 | 2026-11-30 | 2026-12-14 | 14 | 3 | 0 | 3 | 1 | 0 |
| Đối chiếu · main | G13 | unknown | 15 | 9088 | 677 | 8411 | 120 | 8 | 2026-11-01 | 2026-12-14 | 43 | 7 | 0 | 14 | 1 | 0 |
| Đối chiếu · main | G14 | unknown | 5 | 2031 | 168 | 1863 | 47 | 0 | 2026-11-30 | 2026-12-14 | 14 | 3 | 0 | 5 | 0 | 0 |
| Đối chiếu · main | G15 | unknown | 6 | 1735 | 203 | 1532 | 60 | 0 | 2026-11-11 | 2026-12-14 | 33 | 4 | 0 | 3 | 3 | 0 |
| Đối chiếu · ngoài main | G01 | Codex | 2 | 456 | 31 | 425 | 15 | 0 | 2026-12-09 | 2026-12-10 | 1 | 1 | 0 | 2 | 0 | 0 |
| Đối chiếu · ngoài main | G02 | unknown | 1 | 3 | 0 | 3 | 1 | 0 | 2026-11-01 | 2026-11-01 | 0 | 1 | 0 | 1 | 0 | 0 |
| Đối chiếu · ngoài main | G07 | unknown | 1 | 505 | 70 | 435 | 26 | 0 | 2026-11-12 | 2026-11-12 | 0 | 1 | 0 | 1 | 0 | 0 |
| Đối chiếu · ngoài main | G11 | unknown | 1 | 1906 | 119 | 1787 | 29 | 0 | 2026-11-15 | 2026-11-15 | 0 | 1 | 0 | 1 | 0 | 0 |
| Đối chiếu · ngoài main | G12 | Dependabot | 28 | 28 | 28 | 0 | 3 | 0 | 2026-10-26 | 2026-12-14 | 49 | 6 | 0 | 28 | 0 | 0 |
| Đối chiếu · ngoài main | G13 | unknown | 2 | 224 | 118 | 106 | 1 | 0 | 2026-11-11 | 2026-11-11 | 0 | 1 | 0 | 2 | 0 | 0 |
| Đối chiếu · ngoài main | G14 | unknown | 1 | 103 | 7 | 96 | 5 | 0 | 2026-12-13 | 2026-12-13 | 0 | 1 | 0 | 1 | 0 | 0 |

## 2. Theo tuần và nhóm công việc

| Phạm vi | Mã | Tuần | Nhóm | Commit | + | − | Tệp |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Gốc · main | G02 | 2026-W44 | Tài liệu | 1 | 482 | 123 | 4 |
| Gốc · main | G02 | 2026-W45 | Cấu hình / công cụ | 1 | 8 | 0 | 1 |
| Gốc · main | G02 | 2026-W51 | Tài liệu | 1 | 50 | 27 | 4 |
| Gốc · main | G03 | 2026-W51 | Tài liệu | 4 | 525 | 199 | 14 |
| Gốc · main | G05 | 2026-W46 | Backend | 2 | 119 | 5 | 3 |
| Gốc · main | G05 | 2026-W46 | Cấu hình / công cụ | 2 | 11 | 10 | 6 |
| Gốc · main | G05 | 2026-W46 | Kiểm thử | 1 | 1 | 1 | 1 |
| Gốc · main | G05 | 2026-W46 | Tài liệu | 2 | 4416 | 697 | 40 |
| Gốc · main | G05 | 2026-W50 | Backend | 1 | 1712 | 17 | 19 |
| Gốc · main | G05 | 2026-W50 | Cấu hình / công cụ | 1 | 2 | 2 | 1 |
| Gốc · main | G05 | 2026-W50 | Frontend | 1 | 1963 | 1474 | 47 |
| Gốc · main | G05 | 2026-W50 | Kiểm thử | 1 | 2511 | 147 | 19 |
| Gốc · main | G05 | 2026-W50 | Tài liệu | 1 | 57 | 10 | 4 |
| Gốc · main | G05 | 2026-W51 | Tài liệu | 1 | 8 | 0 | 4 |
| Gốc · main | G06 | 2026-W44 | Backend | 2 | 670 | 0 | 7 |
| Gốc · main | G06 | 2026-W44 | Cấu hình / công cụ | 11 | 517 | 74 | 16 |
| Gốc · main | G06 | 2026-W44 | Frontend | 1 | 144 | 0 | 3 |
| Gốc · main | G06 | 2026-W44 | Kiểm thử | 1 | 71 | 0 | 1 |
| Gốc · main | G06 | 2026-W44 | Tài liệu | 7 | 1393 | 23 | 19 |
| Gốc · main | G06 | 2026-W47 | Cấu hình / công cụ | 1 | 1 | 1 | 1 |
| Gốc · main | G09 | 2026-W49 | Backend | 1 | 519 | 5 | 7 |
| Gốc · main | G09 | 2026-W49 | Frontend | 1 | 760 | 6 | 5 |
| Gốc · main | G09 | 2026-W49 | Kiểm thử | 1 | 1616 | 0 | 5 |
| Gốc · main | G09 | 2026-W49 | Tài liệu | 1 | 18 | 1 | 1 |
| Gốc · main | G10 | 2026-W49 | Backend | 1 | 406 | 0 | 4 |
| Gốc · main | G10 | 2026-W49 | Frontend | 1 | 559 | 12 | 6 |
| Gốc · main | G10 | 2026-W49 | Kiểm thử | 1 | 264 | 3 | 2 |
| Gốc · main | G10 | 2026-W49 | Tài liệu | 1 | 2 | 1 | 1 |
| Gốc · main | G10 | 2026-W50 | Backend | 1 | 1408 | 0 | 9 |
| Gốc · main | G10 | 2026-W50 | Cấu hình / công cụ | 1 | 3 | 0 | 1 |
| Gốc · main | G10 | 2026-W50 | Frontend | 1 | 1126 | 8 | 5 |
| Gốc · main | G10 | 2026-W50 | Kiểm thử | 1 | 1380 | 0 | 5 |
| Gốc · main | G10 | 2026-W50 | Tài liệu | 1 | 11 | 1 | 1 |
| Gốc · main | G10 | 2026-W51 | Backend | 1 | 1373 | 5 | 16 |
| Gốc · main | G10 | 2026-W51 | Frontend | 1 | 1240 | 2 | 9 |
| Gốc · main | G10 | 2026-W51 | Kiểm thử | 1 | 1435 | 5 | 8 |
| Gốc · main | G10 | 2026-W51 | Tài liệu | 2 | 11 | 2 | 2 |
| Gốc · main | G13 | 2026-W44 | Backend | 1 | 683 | 46 | 6 |
| Gốc · main | G13 | 2026-W44 | Cấu hình / công cụ | 2 | 85 | 8 | 4 |
| Gốc · main | G13 | 2026-W44 | Kiểm thử | 1 | 595 | 2 | 3 |
| Gốc · main | G13 | 2026-W44 | Tài liệu | 1 | 399 | 42 | 10 |
| Gốc · main | G13 | 2026-W45 | Backend | 1 | 145 | 24 | 8 |
| Gốc · main | G13 | 2026-W45 | Kiểm thử | 1 | 138 | 0 | 1 |
| Gốc · main | G13 | 2026-W45 | Tài liệu | 1 | 182 | 13 | 4 |
| Gốc · main | G13 | 2026-W46 | Backend | 1 | 15 | 15 | 3 |
| Gốc · main | G13 | 2026-W46 | Cấu hình / công cụ | 1 | 4 | 4 | 4 |
| Gốc · main | G13 | 2026-W46 | Frontend | 1 | 2 | 2 | 1 |
| Gốc · main | G13 | 2026-W46 | Kiểm thử | 1 | 14 | 14 | 4 |
| Gốc · main | G13 | 2026-W46 | Tài liệu | 1 | 335 | 162 | 14 |
| Gốc · main | G13 | 2026-W47 | Cấu hình / công cụ | 2 | 7 | 0 | 2 |
| Gốc · main | G13 | 2026-W47 | Frontend | 2 | 3276 | 165 | 38 |
| Gốc · main | G13 | 2026-W47 | Kiểm thử | 2 | 371 | 1 | 6 |
| Gốc · main | G13 | 2026-W47 | Tài liệu | 2 | 93 | 6 | 5 |
| Gốc · main | G13 | 2026-W49 | Backend | 3 | 714 | 8 | 10 |
| Gốc · main | G13 | 2026-W49 | Cấu hình / công cụ | 1 | 66 | 21 | 3 |
| Gốc · main | G13 | 2026-W49 | Frontend | 1 | 763 | 11 | 6 |
| Gốc · main | G13 | 2026-W49 | Kiểm thử | 5 | 775 | 13 | 12 |
| Gốc · main | G13 | 2026-W49 | Tài liệu | 4 | 119 | 91 | 6 |
| Gốc · main | G13 | 2026-W50 | Kiểm thử | 1 | 55 | 7 | 1 |
| Gốc · main | G13 | 2026-W51 | Cấu hình / công cụ | 2 | 13 | 0 | 2 |
| Gốc · main | G13 | 2026-W51 | Kiểm thử | 1 | 18 | 13 | 1 |
| Gốc · main | G13 | 2026-W51 | Tài liệu | 1 | 221 | 9 | 3 |
| Gốc · main | G14 | 2026-W49 | Backend | 1 | 27 | 0 | 3 |
| Gốc · main | G14 | 2026-W49 | Frontend | 2 | 114 | 43 | 4 |
| Gốc · main | G14 | 2026-W49 | Kiểm thử | 2 | 206 | 14 | 4 |
| Gốc · main | G14 | 2026-W49 | Tài liệu | 2 | 23 | 9 | 2 |
| Gốc · main | G14 | 2026-W50 | Backend | 2 | 251 | 3 | 7 |
| Gốc · main | G14 | 2026-W50 | Frontend | 1 | 172 | 1 | 4 |
| Gốc · main | G14 | 2026-W50 | Kiểm thử | 2 | 217 | 3 | 5 |
| Gốc · main | G14 | 2026-W50 | Tài liệu | 2 | 15 | 6 | 1 |
| Gốc · main | G14 | 2026-W51 | Backend | 1 | 323 | 46 | 11 |
| Gốc · main | G14 | 2026-W51 | Frontend | 1 | 202 | 17 | 7 |
| Gốc · main | G14 | 2026-W51 | Kiểm thử | 1 | 440 | 6 | 8 |
| Gốc · main | G14 | 2026-W51 | Tài liệu | 1 | 41 | 20 | 2 |
| Gốc · main | G15 | 2026-W46 | Cấu hình / công cụ | 1 | 74 | 3 | 5 |
| Gốc · main | G15 | 2026-W46 | Kiểm thử | 1 | 8 | 0 | 1 |
| Gốc · main | G15 | 2026-W46 | Tài liệu | 1 | 20 | 12 | 3 |
| Gốc · main | G15 | 2026-W47 | Backend | 1 | 28 | 0 | 2 |
| Gốc · main | G15 | 2026-W47 | Cấu hình / công cụ | 1 | 34 | 2 | 3 |
| Gốc · main | G15 | 2026-W47 | Frontend | 1 | 267 | 0 | 7 |
| Gốc · main | G15 | 2026-W47 | Kiểm thử | 1 | 62 | 0 | 2 |
| Gốc · main | G15 | 2026-W47 | Tài liệu | 1 | 116 | 71 | 9 |
| Gốc · main | G15 | 2026-W49 | Backend | 1 | 42 | 14 | 3 |
| Gốc · main | G15 | 2026-W49 | Kiểm thử | 1 | 79 | 4 | 2 |
| Gốc · main | G15 | 2026-W51 | Backend | 2 | 361 | 44 | 11 |
| Gốc · main | G15 | 2026-W51 | Frontend | 1 | 83 | 10 | 3 |
| Gốc · main | G15 | 2026-W51 | Kiểm thử | 3 | 426 | 23 | 6 |
| Gốc · main | G15 | 2026-W51 | Tài liệu | 1 | 135 | 20 | 6 |
| Gốc · ngoài main | G01 | 2026-W48 | Backend | 1 | 27 | 0 | 3 |
| Gốc · ngoài main | G01 | 2026-W48 | Frontend | 2 | 114 | 43 | 4 |
| Gốc · ngoài main | G01 | 2026-W48 | Kiểm thử | 2 | 206 | 14 | 4 |
| Gốc · ngoài main | G01 | 2026-W48 | Tài liệu | 2 | 23 | 9 | 2 |
| Gốc · ngoài main | G01 | 2026-W49 | Backend | 2 | 111 | 0 | 4 |
| Gốc · ngoài main | G01 | 2026-W49 | Frontend | 2 | 127 | 0 | 3 |
| Gốc · ngoài main | G01 | 2026-W49 | Kiểm thử | 3 | 276 | 0 | 5 |
| Gốc · ngoài main | G01 | 2026-W49 | Tài liệu | 1 | 1 | 1 | 1 |
| Gốc · ngoài main | G01 | 2026-W50 | Backend | 4 | 406 | 21 | 11 |
| Gốc · ngoài main | G01 | 2026-W50 | Frontend | 2 | 262 | 6 | 6 |
| Gốc · ngoài main | G01 | 2026-W50 | Kiểm thử | 5 | 415 | 6 | 7 |
| Gốc · ngoài main | G01 | 2026-W50 | Tài liệu | 4 | 28 | 11 | 1 |
| Gốc · ngoài main | G02 | 2026-W44 | Cấu hình / công cụ | 2 | 11 | 0 | 2 |
| Gốc · ngoài main | G02 | 2026-W44 | Tài liệu | 4 | 482 | 123 | 4 |
| Gốc · ngoài main | G03 | 2026-W51 | Tài liệu | 7 | 525 | 199 | 14 |
| Gốc · ngoài main | G04 | 2026-W51 | Tài liệu | 1 | 50 | 27 | 4 |
| Gốc · ngoài main | G06 | 2026-W46 | Backend | 3 | 148 | 34 | 3 |
| Gốc · ngoài main | G06 | 2026-W46 | Cấu hình / công cụ | 3 | 11 | 10 | 6 |
| Gốc · ngoài main | G06 | 2026-W46 | Kiểm thử | 1 | 1 | 1 | 1 |
| Gốc · ngoài main | G06 | 2026-W46 | Tài liệu | 4 | 4426 | 707 | 40 |
| Gốc · ngoài main | G06 | 2026-W49 | Backend | 1 | 519 | 5 | 7 |
| Gốc · ngoài main | G06 | 2026-W49 | Frontend | 1 | 760 | 6 | 5 |
| Gốc · ngoài main | G06 | 2026-W49 | Kiểm thử | 1 | 1616 | 0 | 5 |
| Gốc · ngoài main | G06 | 2026-W49 | Tài liệu | 1 | 18 | 1 | 1 |
| Gốc · ngoài main | G06 | 2026-W50 | Backend | 2 | 13 | 65 | 3 |
| Gốc · ngoài main | G06 | 2026-W50 | Frontend | 3 | 1071 | 1622 | 30 |
| Gốc · ngoài main | G06 | 2026-W50 | Kiểm thử | 4 | 735 | 150 | 10 |
| Gốc · ngoài main | G06 | 2026-W50 | Tài liệu | 1 | 8 | 0 | 1 |
| Gốc · ngoài main | G06 | 2026-W51 | Tài liệu | 1 | 8 | 0 | 4 |
| Gốc · ngoài main | G07 | 2026-W46 | Backend | 2 | 56 | 0 | 2 |
| Gốc · ngoài main | G07 | 2026-W46 | Cấu hình / công cụ | 3 | 142 | 7 | 5 |
| Gốc · ngoài main | G07 | 2026-W46 | Frontend | 2 | 534 | 0 | 7 |
| Gốc · ngoài main | G07 | 2026-W46 | Kiểm thử | 3 | 132 | 0 | 3 |
| Gốc · ngoài main | G07 | 2026-W46 | Tài liệu | 3 | 248 | 148 | 12 |
| Gốc · ngoài main | G07 | 2026-W48 | Backend | 1 | 42 | 14 | 3 |
| Gốc · ngoài main | G07 | 2026-W48 | Kiểm thử | 1 | 79 | 4 | 2 |
| Gốc · ngoài main | G07 | 2026-W50 | Backend | 1 | 332 | 47 | 6 |
| Gốc · ngoài main | G07 | 2026-W50 | Frontend | 1 | 83 | 10 | 3 |
| Gốc · ngoài main | G07 | 2026-W50 | Kiểm thử | 1 | 229 | 13 | 4 |
| Gốc · ngoài main | G07 | 2026-W50 | Tài liệu | 1 | 133 | 20 | 6 |
| Gốc · ngoài main | G07 | 2026-W51 | Backend | 1 | 22 | 5 | 3 |
| Gốc · ngoài main | G07 | 2026-W51 | Kiểm thử | 2 | 163 | 9 | 4 |
| Gốc · ngoài main | G08 | 2026-W51 | Backend | 1 | 326 | 49 | 12 |
| Gốc · ngoài main | G08 | 2026-W51 | Frontend | 2 | 208 | 23 | 7 |
| Gốc · ngoài main | G08 | 2026-W51 | Kiểm thử | 1 | 440 | 6 | 8 |
| Gốc · ngoài main | G08 | 2026-W51 | Tài liệu | 1 | 40 | 20 | 2 |
| Gốc · ngoài main | G11 | 2026-W46 | Cấu hình / công cụ | 1 | 6 | 0 | 1 |
| Gốc · ngoài main | G11 | 2026-W46 | Frontend | 1 | 1769 | 119 | 25 |
| Gốc · ngoài main | G11 | 2026-W46 | Kiểm thử | 1 | 131 | 0 | 3 |
| Gốc · ngoài main | G11 | 2026-W49 | Backend | 1 | 404 | 2 | 5 |
| Gốc · ngoài main | G11 | 2026-W49 | Frontend | 1 | 559 | 12 | 6 |
| Gốc · ngoài main | G11 | 2026-W49 | Kiểm thử | 1 | 264 | 3 | 2 |
| Gốc · ngoài main | G11 | 2026-W49 | Tài liệu | 1 | 2 | 2 | 1 |
| Gốc · ngoài main | G11 | 2026-W50 | Backend | 1 | 1408 | 0 | 9 |
| Gốc · ngoài main | G11 | 2026-W50 | Cấu hình / công cụ | 1 | 3 | 0 | 1 |
| Gốc · ngoài main | G11 | 2026-W50 | Frontend | 1 | 1126 | 8 | 5 |
| Gốc · ngoài main | G11 | 2026-W50 | Kiểm thử | 2 | 1393 | 13 | 5 |
| Gốc · ngoài main | G11 | 2026-W50 | Tài liệu | 1 | 11 | 1 | 1 |
| Gốc · ngoài main | G11 | 2026-W51 | Backend | 1 | 1373 | 5 | 16 |
| Gốc · ngoài main | G11 | 2026-W51 | Frontend | 1 | 1240 | 2 | 9 |
| Gốc · ngoài main | G11 | 2026-W51 | Kiểm thử | 2 | 1446 | 16 | 8 |
| Gốc · ngoài main | G11 | 2026-W51 | Tài liệu | 2 | 11 | 2 | 2 |
| Gốc · ngoài main | G12 | 2026-W44 | Cấu hình / công cụ | 7 | 7 | 7 | 2 |
| Gốc · ngoài main | G12 | 2026-W46 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Gốc · ngoài main | G12 | 2026-W47 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Gốc · ngoài main | G12 | 2026-W48 | Cấu hình / công cụ | 2 | 2 | 2 | 1 |
| Gốc · ngoài main | G12 | 2026-W50 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Gốc · ngoài main | G12 | 2026-W51 | Cấu hình / công cụ | 4 | 4 | 4 | 1 |
| Gốc · ngoài main | G13 | 2026-W44 | Backend | 3 | 683 | 46 | 6 |
| Gốc · ngoài main | G13 | 2026-W44 | Cấu hình / công cụ | 5 | 103 | 26 | 4 |
| Gốc · ngoài main | G13 | 2026-W44 | Kiểm thử | 3 | 635 | 42 | 3 |
| Gốc · ngoài main | G13 | 2026-W44 | Tài liệu | 4 | 423 | 66 | 10 |
| Gốc · ngoài main | G13 | 2026-W45 | Backend | 1 | 145 | 24 | 8 |
| Gốc · ngoài main | G13 | 2026-W45 | Kiểm thử | 1 | 138 | 0 | 1 |
| Gốc · ngoài main | G13 | 2026-W45 | Tài liệu | 2 | 184 | 15 | 4 |
| Gốc · ngoài main | G13 | 2026-W46 | Backend | 2 | 27 | 27 | 4 |
| Gốc · ngoài main | G13 | 2026-W46 | Cấu hình / công cụ | 2 | 4 | 4 | 4 |
| Gốc · ngoài main | G13 | 2026-W46 | Frontend | 1 | 2 | 2 | 1 |
| Gốc · ngoài main | G13 | 2026-W46 | Kiểm thử | 1 | 14 | 14 | 4 |
| Gốc · ngoài main | G13 | 2026-W46 | Tài liệu | 6 | 629 | 350 | 14 |
| Gốc · ngoài main | G13 | 2026-W47 | Cấu hình / công cụ | 2 | 7 | 0 | 2 |
| Gốc · ngoài main | G13 | 2026-W47 | Frontend | 2 | 3276 | 165 | 38 |
| Gốc · ngoài main | G13 | 2026-W47 | Kiểm thử | 2 | 371 | 1 | 6 |
| Gốc · ngoài main | G13 | 2026-W47 | Tài liệu | 2 | 93 | 6 | 5 |
| Gốc · ngoài main | G13 | 2026-W49 | Backend | 5 | 2035 | 20 | 18 |
| Gốc · ngoài main | G13 | 2026-W49 | Cấu hình / công cụ | 2 | 68 | 23 | 4 |
| Gốc · ngoài main | G13 | 2026-W49 | Frontend | 3 | 1762 | 97 | 29 |
| Gốc · ngoài main | G13 | 2026-W49 | Kiểm thử | 9 | 2014 | 21 | 16 |
| Gốc · ngoài main | G13 | 2026-W49 | Tài liệu | 7 | 126 | 95 | 6 |
| Gốc · ngoài main | G13 | 2026-W50 | Kiểm thử | 1 | 55 | 7 | 1 |
| Gốc · ngoài main | G13 | 2026-W51 | Cấu hình / công cụ | 2 | 13 | 0 | 2 |
| Gốc · ngoài main | G13 | 2026-W51 | Kiểm thử | 1 | 18 | 13 | 1 |
| Gốc · ngoài main | G13 | 2026-W51 | Tài liệu | 1 | 221 | 9 | 3 |
| Gốc · ngoài main | G14 | 2026-W50 | Backend | 1 | 8 | 7 | 2 |
| Gốc · ngoài main | G14 | 2026-W50 | Kiểm thử | 1 | 91 | 0 | 2 |
| Gốc · ngoài main | G14 | 2026-W50 | Tài liệu | 1 | 4 | 0 | 1 |
| Gốc · ngoài main | G14 | 2026-W51 | Backend | 1 | 5 | 5 | 1 |
| Gốc · ngoài main | G16 | 2026-W49 | Backend | 1 | 313 | 0 | 5 |
| Gốc · ngoài main | G16 | 2026-W49 | Kiểm thử | 1 | 272 | 0 | 1 |
| Gốc · ngoài main | G16 | 2026-W49 | Tài liệu | 1 | 35 | 0 | 1 |
| Đối chiếu · main | G02 | 2026-W44 | Tài liệu | 1 | 482 | 123 | 4 |
| Đối chiếu · main | G02 | 2026-W45 | Cấu hình / công cụ | 1 | 8 | 0 | 1 |
| Đối chiếu · main | G02 | 2026-W51 | Tài liệu | 1 | 50 | 27 | 4 |
| Đối chiếu · main | G03 | 2026-W51 | Tài liệu | 4 | 525 | 199 | 14 |
| Đối chiếu · main | G05 | 2026-W46 | Backend | 2 | 119 | 5 | 3 |
| Đối chiếu · main | G05 | 2026-W46 | Cấu hình / công cụ | 2 | 11 | 10 | 6 |
| Đối chiếu · main | G05 | 2026-W46 | Kiểm thử | 1 | 1 | 1 | 1 |
| Đối chiếu · main | G05 | 2026-W46 | Tài liệu | 2 | 4416 | 697 | 40 |
| Đối chiếu · main | G05 | 2026-W50 | Backend | 1 | 1712 | 17 | 19 |
| Đối chiếu · main | G05 | 2026-W50 | Cấu hình / công cụ | 1 | 2 | 2 | 1 |
| Đối chiếu · main | G05 | 2026-W50 | Frontend | 1 | 1963 | 1474 | 47 |
| Đối chiếu · main | G05 | 2026-W50 | Kiểm thử | 1 | 2511 | 147 | 19 |
| Đối chiếu · main | G05 | 2026-W50 | Tài liệu | 1 | 57 | 10 | 4 |
| Đối chiếu · main | G05 | 2026-W51 | Tài liệu | 1 | 8 | 0 | 4 |
| Đối chiếu · main | G06 | 2026-W44 | Backend | 2 | 670 | 0 | 7 |
| Đối chiếu · main | G06 | 2026-W44 | Cấu hình / công cụ | 11 | 517 | 74 | 16 |
| Đối chiếu · main | G06 | 2026-W44 | Frontend | 1 | 144 | 0 | 3 |
| Đối chiếu · main | G06 | 2026-W44 | Kiểm thử | 1 | 71 | 0 | 1 |
| Đối chiếu · main | G06 | 2026-W44 | Tài liệu | 7 | 1393 | 23 | 19 |
| Đối chiếu · main | G06 | 2026-W47 | Cấu hình / công cụ | 1 | 1 | 1 | 1 |
| Đối chiếu · main | G09 | 2026-W49 | Backend | 1 | 519 | 5 | 7 |
| Đối chiếu · main | G09 | 2026-W49 | Frontend | 1 | 760 | 6 | 5 |
| Đối chiếu · main | G09 | 2026-W49 | Kiểm thử | 1 | 1616 | 0 | 5 |
| Đối chiếu · main | G09 | 2026-W49 | Tài liệu | 1 | 18 | 1 | 1 |
| Đối chiếu · main | G10 | 2026-W49 | Backend | 1 | 406 | 0 | 4 |
| Đối chiếu · main | G10 | 2026-W49 | Frontend | 1 | 559 | 12 | 6 |
| Đối chiếu · main | G10 | 2026-W49 | Kiểm thử | 1 | 264 | 3 | 2 |
| Đối chiếu · main | G10 | 2026-W49 | Tài liệu | 1 | 2 | 1 | 1 |
| Đối chiếu · main | G10 | 2026-W50 | Backend | 1 | 1408 | 0 | 9 |
| Đối chiếu · main | G10 | 2026-W50 | Cấu hình / công cụ | 1 | 3 | 0 | 1 |
| Đối chiếu · main | G10 | 2026-W50 | Frontend | 1 | 1126 | 8 | 5 |
| Đối chiếu · main | G10 | 2026-W50 | Kiểm thử | 1 | 1380 | 0 | 5 |
| Đối chiếu · main | G10 | 2026-W50 | Tài liệu | 1 | 11 | 1 | 1 |
| Đối chiếu · main | G10 | 2026-W51 | Backend | 1 | 1373 | 5 | 16 |
| Đối chiếu · main | G10 | 2026-W51 | Frontend | 1 | 1240 | 2 | 9 |
| Đối chiếu · main | G10 | 2026-W51 | Kiểm thử | 1 | 1435 | 5 | 8 |
| Đối chiếu · main | G10 | 2026-W51 | Tài liệu | 2 | 11 | 2 | 2 |
| Đối chiếu · main | G13 | 2026-W44 | Backend | 1 | 683 | 46 | 6 |
| Đối chiếu · main | G13 | 2026-W44 | Cấu hình / công cụ | 2 | 85 | 8 | 4 |
| Đối chiếu · main | G13 | 2026-W44 | Kiểm thử | 1 | 595 | 2 | 3 |
| Đối chiếu · main | G13 | 2026-W44 | Tài liệu | 1 | 399 | 42 | 10 |
| Đối chiếu · main | G13 | 2026-W45 | Backend | 1 | 145 | 24 | 8 |
| Đối chiếu · main | G13 | 2026-W45 | Kiểm thử | 1 | 138 | 0 | 1 |
| Đối chiếu · main | G13 | 2026-W45 | Tài liệu | 1 | 182 | 13 | 4 |
| Đối chiếu · main | G13 | 2026-W46 | Backend | 1 | 15 | 15 | 3 |
| Đối chiếu · main | G13 | 2026-W46 | Cấu hình / công cụ | 1 | 4 | 4 | 4 |
| Đối chiếu · main | G13 | 2026-W46 | Frontend | 1 | 2 | 2 | 1 |
| Đối chiếu · main | G13 | 2026-W46 | Kiểm thử | 1 | 14 | 14 | 4 |
| Đối chiếu · main | G13 | 2026-W46 | Tài liệu | 1 | 335 | 162 | 14 |
| Đối chiếu · main | G13 | 2026-W47 | Cấu hình / công cụ | 2 | 7 | 0 | 2 |
| Đối chiếu · main | G13 | 2026-W47 | Frontend | 2 | 3276 | 165 | 38 |
| Đối chiếu · main | G13 | 2026-W47 | Kiểm thử | 2 | 371 | 1 | 6 |
| Đối chiếu · main | G13 | 2026-W47 | Tài liệu | 2 | 93 | 6 | 5 |
| Đối chiếu · main | G13 | 2026-W49 | Backend | 3 | 714 | 8 | 10 |
| Đối chiếu · main | G13 | 2026-W49 | Cấu hình / công cụ | 1 | 66 | 21 | 3 |
| Đối chiếu · main | G13 | 2026-W49 | Frontend | 1 | 763 | 11 | 6 |
| Đối chiếu · main | G13 | 2026-W49 | Kiểm thử | 5 | 775 | 13 | 12 |
| Đối chiếu · main | G13 | 2026-W49 | Tài liệu | 4 | 119 | 91 | 6 |
| Đối chiếu · main | G13 | 2026-W50 | Kiểm thử | 1 | 55 | 7 | 1 |
| Đối chiếu · main | G13 | 2026-W51 | Cấu hình / công cụ | 2 | 13 | 0 | 2 |
| Đối chiếu · main | G13 | 2026-W51 | Kiểm thử | 1 | 18 | 13 | 1 |
| Đối chiếu · main | G13 | 2026-W51 | Tài liệu | 1 | 221 | 9 | 3 |
| Đối chiếu · main | G14 | 2026-W49 | Backend | 1 | 27 | 0 | 3 |
| Đối chiếu · main | G14 | 2026-W49 | Frontend | 2 | 114 | 43 | 4 |
| Đối chiếu · main | G14 | 2026-W49 | Kiểm thử | 2 | 206 | 14 | 4 |
| Đối chiếu · main | G14 | 2026-W49 | Tài liệu | 2 | 23 | 9 | 2 |
| Đối chiếu · main | G14 | 2026-W50 | Backend | 2 | 251 | 3 | 7 |
| Đối chiếu · main | G14 | 2026-W50 | Frontend | 1 | 172 | 1 | 4 |
| Đối chiếu · main | G14 | 2026-W50 | Kiểm thử | 2 | 217 | 3 | 5 |
| Đối chiếu · main | G14 | 2026-W50 | Tài liệu | 2 | 15 | 6 | 1 |
| Đối chiếu · main | G14 | 2026-W51 | Backend | 1 | 323 | 46 | 11 |
| Đối chiếu · main | G14 | 2026-W51 | Frontend | 1 | 202 | 17 | 7 |
| Đối chiếu · main | G14 | 2026-W51 | Kiểm thử | 1 | 440 | 6 | 8 |
| Đối chiếu · main | G14 | 2026-W51 | Tài liệu | 1 | 41 | 20 | 2 |
| Đối chiếu · main | G15 | 2026-W46 | Cấu hình / công cụ | 1 | 74 | 3 | 5 |
| Đối chiếu · main | G15 | 2026-W46 | Kiểm thử | 1 | 8 | 0 | 1 |
| Đối chiếu · main | G15 | 2026-W46 | Tài liệu | 1 | 20 | 12 | 3 |
| Đối chiếu · main | G15 | 2026-W47 | Backend | 1 | 28 | 0 | 2 |
| Đối chiếu · main | G15 | 2026-W47 | Cấu hình / công cụ | 1 | 34 | 2 | 3 |
| Đối chiếu · main | G15 | 2026-W47 | Frontend | 1 | 267 | 0 | 7 |
| Đối chiếu · main | G15 | 2026-W47 | Kiểm thử | 1 | 62 | 0 | 2 |
| Đối chiếu · main | G15 | 2026-W47 | Tài liệu | 1 | 116 | 71 | 9 |
| Đối chiếu · main | G15 | 2026-W49 | Backend | 1 | 42 | 14 | 3 |
| Đối chiếu · main | G15 | 2026-W49 | Kiểm thử | 1 | 79 | 4 | 2 |
| Đối chiếu · main | G15 | 2026-W51 | Backend | 2 | 361 | 44 | 11 |
| Đối chiếu · main | G15 | 2026-W51 | Frontend | 1 | 83 | 10 | 3 |
| Đối chiếu · main | G15 | 2026-W51 | Kiểm thử | 3 | 426 | 23 | 6 |
| Đối chiếu · main | G15 | 2026-W51 | Tài liệu | 1 | 135 | 20 | 6 |
| Đối chiếu · ngoài main | G01 | 2026-W50 | Backend | 2 | 155 | 18 | 7 |
| Đối chiếu · ngoài main | G01 | 2026-W50 | Frontend | 1 | 90 | 5 | 3 |
| Đối chiếu · ngoài main | G01 | 2026-W50 | Kiểm thử | 2 | 198 | 3 | 4 |
| Đối chiếu · ngoài main | G01 | 2026-W50 | Tài liệu | 2 | 13 | 5 | 1 |
| Đối chiếu · ngoài main | G02 | 2026-W44 | Cấu hình / công cụ | 1 | 3 | 0 | 1 |
| Đối chiếu · ngoài main | G07 | 2026-W46 | Backend | 1 | 28 | 0 | 2 |
| Đối chiếu · ngoài main | G07 | 2026-W46 | Cấu hình / công cụ | 1 | 34 | 2 | 3 |
| Đối chiếu · ngoài main | G07 | 2026-W46 | Frontend | 1 | 267 | 0 | 7 |
| Đối chiếu · ngoài main | G07 | 2026-W46 | Kiểm thử | 1 | 62 | 0 | 2 |
| Đối chiếu · ngoài main | G07 | 2026-W46 | Tài liệu | 1 | 114 | 68 | 10 |
| Đối chiếu · ngoài main | G11 | 2026-W46 | Cấu hình / công cụ | 1 | 6 | 0 | 1 |
| Đối chiếu · ngoài main | G11 | 2026-W46 | Frontend | 1 | 1769 | 119 | 25 |
| Đối chiếu · ngoài main | G11 | 2026-W46 | Kiểm thử | 1 | 131 | 0 | 3 |
| Đối chiếu · ngoài main | G12 | 2026-W44 | Cấu hình / công cụ | 7 | 7 | 7 | 2 |
| Đối chiếu · ngoài main | G12 | 2026-W46 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Đối chiếu · ngoài main | G12 | 2026-W47 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Đối chiếu · ngoài main | G12 | 2026-W48 | Cấu hình / công cụ | 2 | 2 | 2 | 1 |
| Đối chiếu · ngoài main | G12 | 2026-W50 | Cấu hình / công cụ | 5 | 5 | 5 | 1 |
| Đối chiếu · ngoài main | G12 | 2026-W51 | Cấu hình / công cụ | 4 | 4 | 4 | 1 |
| Đối chiếu · ngoài main | G13 | 2026-W46 | Tài liệu | 2 | 224 | 118 | 1 |
| Đối chiếu · ngoài main | G14 | 2026-W50 | Backend | 1 | 8 | 7 | 2 |
| Đối chiếu · ngoài main | G14 | 2026-W50 | Kiểm thử | 1 | 91 | 0 | 2 |
| Đối chiếu · ngoài main | G14 | 2026-W50 | Tài liệu | 1 | 4 | 0 | 1 |

## 3. Tệp thống kê riêng

| Phạm vi | Nhóm | Tệp | Nhị phân | + | − |
| --- | --- | --- | --- | --- | --- |
| Gốc · main | Lockfile | 1 | 0 | 8526 | 10 |
| Gốc · main | Mẫu / bên thứ ba | 1 | 0 | 10 | 3 |
| Gốc · main | Thiết kế | 55 | 0 | 3191 | 14 |
| Gốc · ngoài main | Lockfile | 1 | 0 | 10086 | 4639 |
| Gốc · ngoài main | Mẫu / bên thứ ba | 1 | 0 | 4 | 4 |
| Gốc · ngoài main | Thiết kế | 55 | 0 | 3191 | 14 |
| Đối chiếu · main | Lockfile | 1 | 0 | 8526 | 10 |
| Đối chiếu · main | Mẫu / bên thứ ba | 1 | 0 | 10 | 3 |
| Đối chiếu · main | Thiết kế | 55 | 0 | 3191 | 14 |
| Đối chiếu · ngoài main | Lockfile | 1 | 0 | 9920 | 4629 |
| Đối chiếu · ngoài main | Mẫu / bên thứ ba | 1 | 0 | 1 | 1 |

## 4. PR & rà soát (mã Pxx, không tự ánh xạ với mã Gxx)

Đọc được review của 59/80 PR. PR không đọc được review là unknown, không kết luận không có review. Ý kiến review là sự kiện, không phải số người.
| Mã | PR | Gộp | Đóng không gộp | Mở | Có dữ liệu review | Duyệt nhận | YC sửa nhận | Nhận xét nhận | Review hủy | Review chờ | Bình luận PR | Nguồn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BOT | 28 | 0 | 28 | 0 | 23 | 0 | 0 | 0 | 0 | 0 | 19 | [#47](https://github.com/BTL-IT3180/gearloop/pull/47), [#49](https://github.com/BTL-IT3180/gearloop/pull/49), [#50](https://github.com/BTL-IT3180/gearloop/pull/50), [#51](https://github.com/BTL-IT3180/gearloop/pull/51), [#52](https://github.com/BTL-IT3180/gearloop/pull/52), [#53](https://github.com/BTL-IT3180/gearloop/pull/53), [#54](https://github.com/BTL-IT3180/gearloop/pull/54), [#188](https://github.com/BTL-IT3180/gearloop/pull/188), [#189](https://github.com/BTL-IT3180/gearloop/pull/189), [#190](https://github.com/BTL-IT3180/gearloop/pull/190), [#191](https://github.com/BTL-IT3180/gearloop/pull/191), [#192](https://github.com/BTL-IT3180/gearloop/pull/192), [#202](https://github.com/BTL-IT3180/gearloop/pull/202), [#203](https://github.com/BTL-IT3180/gearloop/pull/203), [#204](https://github.com/BTL-IT3180/gearloop/pull/204), [#205](https://github.com/BTL-IT3180/gearloop/pull/205), [#206](https://github.com/BTL-IT3180/gearloop/pull/206), [#209](https://github.com/BTL-IT3180/gearloop/pull/209), [#210](https://github.com/BTL-IT3180/gearloop/pull/210), [#225](https://github.com/BTL-IT3180/gearloop/pull/225), [#226](https://github.com/BTL-IT3180/gearloop/pull/226), [#227](https://github.com/BTL-IT3180/gearloop/pull/227), [#228](https://github.com/BTL-IT3180/gearloop/pull/228), [#229](https://github.com/BTL-IT3180/gearloop/pull/229), [#242](https://github.com/BTL-IT3180/gearloop/pull/242), [#243](https://github.com/BTL-IT3180/gearloop/pull/243), [#244](https://github.com/BTL-IT3180/gearloop/pull/244), [#245](https://github.com/BTL-IT3180/gearloop/pull/245) |
| P01 | 5 | 4 | 1 | 0 | 5 | 4 | 1 | 0 | 0 | 0 | 1 | [#201](https://github.com/BTL-IT3180/gearloop/pull/201), [#214](https://github.com/BTL-IT3180/gearloop/pull/214), [#236](https://github.com/BTL-IT3180/gearloop/pull/236), [#253](https://github.com/BTL-IT3180/gearloop/pull/253), [#254](https://github.com/BTL-IT3180/gearloop/pull/254) |
| P03 | 4 | 3 | 1 | 0 | 4 | 3 | 0 | 0 | 0 | 0 | 1 | [#182](https://github.com/BTL-IT3180/gearloop/pull/182), [#186](https://github.com/BTL-IT3180/gearloop/pull/186), [#187](https://github.com/BTL-IT3180/gearloop/pull/187), [#250](https://github.com/BTL-IT3180/gearloop/pull/250) |
| P04 | 4 | 4 | 0 | 0 | 4 | 4 | 0 | 0 | 0 | 0 | 0 | [#238](https://github.com/BTL-IT3180/gearloop/pull/238), [#239](https://github.com/BTL-IT3180/gearloop/pull/239), [#240](https://github.com/BTL-IT3180/gearloop/pull/240), [#255](https://github.com/BTL-IT3180/gearloop/pull/255) |
| P05 | 16 | 15 | 1 | 0 | 10 | 10 | 0 | 1 | 0 | 0 | 2 | [#184](https://github.com/BTL-IT3180/gearloop/pull/184), [#185](https://github.com/BTL-IT3180/gearloop/pull/185), [#193](https://github.com/BTL-IT3180/gearloop/pull/193), [#195](https://github.com/BTL-IT3180/gearloop/pull/195), [#196](https://github.com/BTL-IT3180/gearloop/pull/196), [#207](https://github.com/BTL-IT3180/gearloop/pull/207), [#208](https://github.com/BTL-IT3180/gearloop/pull/208), [#215](https://github.com/BTL-IT3180/gearloop/pull/215), [#216](https://github.com/BTL-IT3180/gearloop/pull/216), [#217](https://github.com/BTL-IT3180/gearloop/pull/217), [#218](https://github.com/BTL-IT3180/gearloop/pull/218), [#219](https://github.com/BTL-IT3180/gearloop/pull/219), [#231](https://github.com/BTL-IT3180/gearloop/pull/231), [#241](https://github.com/BTL-IT3180/gearloop/pull/241), [#247](https://github.com/BTL-IT3180/gearloop/pull/247), [#248](https://github.com/BTL-IT3180/gearloop/pull/248) |
| P06 | 4 | 4 | 0 | 0 | 3 | 3 | 0 | 0 | 0 | 0 | 1 | [#197](https://github.com/BTL-IT3180/gearloop/pull/197), [#199](https://github.com/BTL-IT3180/gearloop/pull/199), [#230](https://github.com/BTL-IT3180/gearloop/pull/230), [#246](https://github.com/BTL-IT3180/gearloop/pull/246) |
| P07 | 2 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | [#220](https://github.com/BTL-IT3180/gearloop/pull/220), [#221](https://github.com/BTL-IT3180/gearloop/pull/221) |
| P08 | 10 | 6 | 4 | 0 | 3 | 3 | 1 | 0 | 0 | 0 | 5 | [#212](https://github.com/BTL-IT3180/gearloop/pull/212), [#213](https://github.com/BTL-IT3180/gearloop/pull/213), [#222](https://github.com/BTL-IT3180/gearloop/pull/222), [#223](https://github.com/BTL-IT3180/gearloop/pull/223), [#224](https://github.com/BTL-IT3180/gearloop/pull/224), [#232](https://github.com/BTL-IT3180/gearloop/pull/232), [#233](https://github.com/BTL-IT3180/gearloop/pull/233), [#234](https://github.com/BTL-IT3180/gearloop/pull/234), [#235](https://github.com/BTL-IT3180/gearloop/pull/235), [#249](https://github.com/BTL-IT3180/gearloop/pull/249) |
| P09 | 7 | 6 | 1 | 0 | 7 | 6 | 1 | 2 | 0 | 0 | 1 | [#194](https://github.com/BTL-IT3180/gearloop/pull/194), [#198](https://github.com/BTL-IT3180/gearloop/pull/198), [#200](https://github.com/BTL-IT3180/gearloop/pull/200), [#211](https://github.com/BTL-IT3180/gearloop/pull/211), [#237](https://github.com/BTL-IT3180/gearloop/pull/237), [#251](https://github.com/BTL-IT3180/gearloop/pull/251), [#252](https://github.com/BTL-IT3180/gearloop/pull/252) |

Review đã thực hiện (trong tập truy xuất được):

| Mã | Duyệt | Yêu cầu sửa | Nhận xét | Hủy | Chờ |
| --- | --- | --- | --- | --- | --- |
| P01 | 2 | 0 | 0 | 0 | 0 |
| P03 | 6 | 0 | 0 | 0 | 0 |
| P05 | 16 | 3 | 2 | 0 | 0 |
| P06 | 8 | 0 | 0 | 0 | 0 |
| P08 | 0 | 0 | 1 | 0 | 0 |
| P09 | 1 | 0 | 0 | 0 | 0 |

Ví dụ kiểm chứng: [PR #249](https://github.com/BTL-IT3180/gearloop/pull/249), [CI trên b328f68](https://github.com/BTL-IT3180/gearloop/actions/runs/49340117992).

## 5. Dấu vết đối chiếu và biến động

| Commit | Đường dẫn | Nhóm | + | − | Đổi tên |
| --- | --- | --- | --- | --- | --- |
| [ec69e7a](https://github.com/BTL-IT3180/gearloop/commit/ec69e7a16e92c4f447bf025ad311c18f19613e2d) | package-lock.json | Lockfile | 8360 | 0 | Không |
| [f1742e4](https://github.com/BTL-IT3180/gearloop/commit/f1742e49534f411c34f44e85e77aa315b7fefcee) | docs/user-stories/gearloop_user_story_specs.md | Tài liệu | 1638 | 0 | Không |
| [0445c02](https://github.com/BTL-IT3180/gearloop/commit/0445c0236832c5bba87309cca8d5a7238b90e523) | package-lock.json | Lockfile | 1289 | 163 | Không |
| [f95d16f](https://github.com/BTL-IT3180/gearloop/commit/f95d16fc7388a3f26902cf481aeb3a5fae66e3f5) | package-lock.json | Lockfile | 989 | 422 | Không |
| [9029af6](https://github.com/BTL-IT3180/gearloop/commit/9029af652bd7337c0dcd47e79b6d12ff92533d35) | src/app/globals.css | Frontend | 1336 | 12 | Không |
| [95b04e7](https://github.com/BTL-IT3180/gearloop/commit/95b04e73798f4428f73df617915cfde4af106fe9) | package-lock.json | Lockfile | 713 | 612 | Không |
| [a94c536](https://github.com/BTL-IT3180/gearloop/commit/a94c536263bfbde7c467aa0c754acc4fda73812d) | package-lock.json | Lockfile | 713 | 612 | Không |
| [eeaa740](https://github.com/BTL-IT3180/gearloop/commit/eeaa740c471add1d5db3b15cf97b33870a9e79aa) | package-lock.json | Lockfile | 699 | 617 | Không |

Thiết kế và lockfile được tách khỏi số dòng mã; xóa nhiều hoặc đổi tên là tín hiệu để xem diff, không phải điểm trừ.

<details><summary>Bằng chứng loại trùng: SHA nguồn và nơi đã tính</summary>

| SHA nguồn ngoài main | Đã tính qua |
| --- | --- |
| [021e320](https://github.com/BTL-IT3180/gearloop/commit/021e32016e77847650559d83f4894c83b5fae01f) | [squash PR #236](https://github.com/BTL-IT3180/gearloop/pull/236) |
| [051524e](https://github.com/BTL-IT3180/gearloop/commit/051524e42f54d423ce995e17d9e77c6d28e75604) | [squash PR #214](https://github.com/BTL-IT3180/gearloop/pull/214) |
| [05c1acc](https://github.com/BTL-IT3180/gearloop/commit/05c1accdf5d7004a7c6dc67b7dcd564e4911b0dd) | [squash PR #240](https://github.com/BTL-IT3180/gearloop/pull/240) |
| [0715fdf](https://github.com/BTL-IT3180/gearloop/commit/0715fdf7a48a9900260fd82c1a8a84cbf88a47d2) | [squash PR #237](https://github.com/BTL-IT3180/gearloop/pull/237) |
| [0992287](https://github.com/BTL-IT3180/gearloop/commit/0992287fca8a9e392efc343d8d3db97f53029f18) | [squash PR #199](https://github.com/BTL-IT3180/gearloop/pull/199) |
| [0d6b564](https://github.com/BTL-IT3180/gearloop/commit/0d6b564d1ac9d60e439473faa3cd0ac501aa8f54) | [squash PR #254](https://github.com/BTL-IT3180/gearloop/pull/254) |
| [0db74b3](https://github.com/BTL-IT3180/gearloop/commit/0db74b3e1c0794de5f74159456bf0389e5618f83) | [squash PR #221](https://github.com/BTL-IT3180/gearloop/pull/221) |
| [0ed5e1e](https://github.com/BTL-IT3180/gearloop/commit/0ed5e1e21a3a4a6a57f310abad5f1039f86cb8ea) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [11ed39a](https://github.com/BTL-IT3180/gearloop/commit/11ed39a043b85d86b7073891a24ed695514349c7) | [squash PR #213](https://github.com/BTL-IT3180/gearloop/pull/213) |
| [1462108](https://github.com/BTL-IT3180/gearloop/commit/14621081c2011b2981e960dddc4d6ed08dd04d34) | [squash PR #200](https://github.com/BTL-IT3180/gearloop/pull/200) |
| [17f2606](https://github.com/BTL-IT3180/gearloop/commit/17f26069d231e103a2fcc382e874ee1002a65a97) | [squash PR #233](https://github.com/BTL-IT3180/gearloop/pull/233) |
| [199b986](https://github.com/BTL-IT3180/gearloop/commit/199b98651d62a05482a2a33484356eec301b7c76) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [1b9fe83](https://github.com/BTL-IT3180/gearloop/commit/1b9fe83c33ed7abe419ff4912e4c1010784df5c6) | [squash PR #218](https://github.com/BTL-IT3180/gearloop/pull/218) |
| [1ba85d1](https://github.com/BTL-IT3180/gearloop/commit/1ba85d1386542d71eef31d90d25030a50b143c5f) | [squash PR #247](https://github.com/BTL-IT3180/gearloop/pull/247) |
| [1f0290d](https://github.com/BTL-IT3180/gearloop/commit/1f0290d0d91383bf2528b986c911a926b77b2e21) | [squash PR #236](https://github.com/BTL-IT3180/gearloop/pull/236) |
| [1fd3c11](https://github.com/BTL-IT3180/gearloop/commit/1fd3c112faef1de9b3472dbe751c25f5d4cc1a6b) | [squash PR #185](https://github.com/BTL-IT3180/gearloop/pull/185) |
| [1fd4acd](https://github.com/BTL-IT3180/gearloop/commit/1fd4acd7bde69d337f179144d36c393619692277) | [squash PR #241](https://github.com/BTL-IT3180/gearloop/pull/241) |
| [2a97063](https://github.com/BTL-IT3180/gearloop/commit/2a97063a71e2bce6016b8ac3c6dade500d59f1b9) | [squash PR #207](https://github.com/BTL-IT3180/gearloop/pull/207) |
| [39e74cc](https://github.com/BTL-IT3180/gearloop/commit/39e74ccabe0d0a88ef14e27e3666f9e0e23d6b30) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [3d439fb](https://github.com/BTL-IT3180/gearloop/commit/3d439fb4dfc15827318899d8ad5791d2332cbb64) | [squash PR #212](https://github.com/BTL-IT3180/gearloop/pull/212) |
| [489acb0](https://github.com/BTL-IT3180/gearloop/commit/489acb0e3f8b69295ee5680fabf4d6b064b4bc5a) | [squash PR #249](https://github.com/BTL-IT3180/gearloop/pull/249) |
| [4d97b84](https://github.com/BTL-IT3180/gearloop/commit/4d97b84b6a66c33ae26e69511df58db676fef9d3) | [squash PR #253](https://github.com/BTL-IT3180/gearloop/pull/253) |
| [4f50082](https://github.com/BTL-IT3180/gearloop/commit/4f50082555d01016d5f8d687165b0fc654a862c9) | [squash PR #199](https://github.com/BTL-IT3180/gearloop/pull/199) |
| [5110bbc](https://github.com/BTL-IT3180/gearloop/commit/5110bbc5d3a58f8eb7b0d9357126631fa784eaa6) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [51e886b](https://github.com/BTL-IT3180/gearloop/commit/51e886b04ba55137f473be26b59f92bc167fe358) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [569cb9f](https://github.com/BTL-IT3180/gearloop/commit/569cb9f7067a8099bea4eaa6bd8ae32e62a6825e) | [squash PR #249](https://github.com/BTL-IT3180/gearloop/pull/249) |
| [5704271](https://github.com/BTL-IT3180/gearloop/commit/5704271a8b0c0aaff2ed01ce2affa58a8b1155ec) | [squash PR #246](https://github.com/BTL-IT3180/gearloop/pull/246) |
| [6a322f8](https://github.com/BTL-IT3180/gearloop/commit/6a322f85f01b894814575b906d8e0c78e76acc8f) | [squash PR #215](https://github.com/BTL-IT3180/gearloop/pull/215) |
| [6c7bc1a](https://github.com/BTL-IT3180/gearloop/commit/6c7bc1a2621eca324615e1517179c14e1f77fc46) | [squash PR #182](https://github.com/BTL-IT3180/gearloop/pull/182) |
| [6fec181](https://github.com/BTL-IT3180/gearloop/commit/6fec1818b6802b0d225461b6e5d614a22c7712a6) | [squash PR #199](https://github.com/BTL-IT3180/gearloop/pull/199) |
| [719167e](https://github.com/BTL-IT3180/gearloop/commit/719167e300a7ae13517d5dfb44556d8314bade38) | [squash PR #238](https://github.com/BTL-IT3180/gearloop/pull/238) |
| [759a9cc](https://github.com/BTL-IT3180/gearloop/commit/759a9ccc14e0a91659e3fec19fa2758c2d6758eb) | [squash PR #184](https://github.com/BTL-IT3180/gearloop/pull/184) |
| [75d09f6](https://github.com/BTL-IT3180/gearloop/commit/75d09f63593b3174a30c29395f4e0bb6b074835d) | [squash PR #208](https://github.com/BTL-IT3180/gearloop/pull/208) |
| [75d5385](https://github.com/BTL-IT3180/gearloop/commit/75d5385a6c4d7a5622deb6178923e617d8770e60) | [squash PR #231](https://github.com/BTL-IT3180/gearloop/pull/231) |
| [7bb34de](https://github.com/BTL-IT3180/gearloop/commit/7bb34deddfd85bef061c9d42277ad7ce7de8e379) | [squash PR #249](https://github.com/BTL-IT3180/gearloop/pull/249) |
| [7d7e746](https://github.com/BTL-IT3180/gearloop/commit/7d7e74668309642b346f6eb0d66d0cecf68e07a4) | [squash PR #238](https://github.com/BTL-IT3180/gearloop/pull/238) |
| [7fd5146](https://github.com/BTL-IT3180/gearloop/commit/7fd51467fe270808e2d906a7688641280dc9d987) | [squash PR #255](https://github.com/BTL-IT3180/gearloop/pull/255) |
| [894868a](https://github.com/BTL-IT3180/gearloop/commit/894868ad6a48950e498354e1377ea7ea3adeab81) | [squash PR #240](https://github.com/BTL-IT3180/gearloop/pull/240) |
| [8f84e84](https://github.com/BTL-IT3180/gearloop/commit/8f84e8425e2dfc3c6e11ba896bf37a735deb48eb) | [squash PR #196](https://github.com/BTL-IT3180/gearloop/pull/196) |
| [8fba03c](https://github.com/BTL-IT3180/gearloop/commit/8fba03c6731512ec98b46bd03fcb19719e5aac2b) | [squash PR #232](https://github.com/BTL-IT3180/gearloop/pull/232) |
| [907ca71](https://github.com/BTL-IT3180/gearloop/commit/907ca7186df1fb41f24308469f5f323e1aa78d32) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [90cab27](https://github.com/BTL-IT3180/gearloop/commit/90cab272d44b6b20e9bb226e0df35530f4495e77) | [squash PR #193](https://github.com/BTL-IT3180/gearloop/pull/193) |
| [9f8bfb8](https://github.com/BTL-IT3180/gearloop/commit/9f8bfb888770910c3f88078c3b24090ae06898f0) | [squash PR #250](https://github.com/BTL-IT3180/gearloop/pull/250) |
| [a440d42](https://github.com/BTL-IT3180/gearloop/commit/a440d42bb23db292d32a958f66fa4359481f3675) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [a47dca0](https://github.com/BTL-IT3180/gearloop/commit/a47dca06ca1a8cf9147c621cffc88532061cd9d6) | [squash PR #248](https://github.com/BTL-IT3180/gearloop/pull/248) |
| [a4d5586](https://github.com/BTL-IT3180/gearloop/commit/a4d558615d5ec9a612e09543a37c848334e3b4d8) | [squash PR #212](https://github.com/BTL-IT3180/gearloop/pull/212) |
| [a931b37](https://github.com/BTL-IT3180/gearloop/commit/a931b3763cb781331339d65c3ea55d2bc1d7e480) | [squash PR #182](https://github.com/BTL-IT3180/gearloop/pull/182) |
| [ab73ba5](https://github.com/BTL-IT3180/gearloop/commit/ab73ba5f2fe0e5cf32d68fbea5062f642133f2cb) | [squash PR #253](https://github.com/BTL-IT3180/gearloop/pull/253) |
| [b359da0](https://github.com/BTL-IT3180/gearloop/commit/b359da0c75d9fe384adb713b98178cf7dba9b419) | [squash PR #211](https://github.com/BTL-IT3180/gearloop/pull/211) |
| [b843a51](https://github.com/BTL-IT3180/gearloop/commit/b843a518f91f6fef2adf85a89744ddb9ed531ac5) | [squash PR #184](https://github.com/BTL-IT3180/gearloop/pull/184) |
| [b9e2b02](https://github.com/BTL-IT3180/gearloop/commit/b9e2b022c5989a980b3dff3386a348f079ab6c61) | [squash PR #193](https://github.com/BTL-IT3180/gearloop/pull/193) |
| [bea7198](https://github.com/BTL-IT3180/gearloop/commit/bea71982886e7b062f3f5ac31f0ea7d375e4b79a) | [squash PR #184](https://github.com/BTL-IT3180/gearloop/pull/184) |
| [bfb9b4e](https://github.com/BTL-IT3180/gearloop/commit/bfb9b4e6b3ad67d8424d6f7a35713c31f2f8f086) | [squash PR #194](https://github.com/BTL-IT3180/gearloop/pull/194) |
| [c112224](https://github.com/BTL-IT3180/gearloop/commit/c112224fccdc41e5f268c8ac15d918085c9c7732) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [c84134f](https://github.com/BTL-IT3180/gearloop/commit/c84134f845b9d9b5bdc5b3519a4e426e17478cbf) | [squash PR #196](https://github.com/BTL-IT3180/gearloop/pull/196) |
| [cc59000](https://github.com/BTL-IT3180/gearloop/commit/cc590005cfc03455fb6dfa9564477d35597b7f5f) | [squash PR #239](https://github.com/BTL-IT3180/gearloop/pull/239) |
| [cd491f3](https://github.com/BTL-IT3180/gearloop/commit/cd491f3663be391392da75eb733a7beb7b0bd1d6) | [squash PR #186](https://github.com/BTL-IT3180/gearloop/pull/186) |
| [cfb4bf0](https://github.com/BTL-IT3180/gearloop/commit/cfb4bf03509e1a6e3af7262962a4c8f4dc4a5513) | [squash PR #196](https://github.com/BTL-IT3180/gearloop/pull/196) |
| [d55a5f7](https://github.com/BTL-IT3180/gearloop/commit/d55a5f755dc9d50af615eb924e8d2daece74daa9) | [squash PR #196](https://github.com/BTL-IT3180/gearloop/pull/196) |
| [d8aac77](https://github.com/BTL-IT3180/gearloop/commit/d8aac77575faf21bd1acb2e665756b80533174dd) | [squash PR #185](https://github.com/BTL-IT3180/gearloop/pull/185) |
| [db9946f](https://github.com/BTL-IT3180/gearloop/commit/db9946fb44bb2b757cf1086373fa1a05946b322a) | [squash PR #185](https://github.com/BTL-IT3180/gearloop/pull/185) |
| [dc3f735](https://github.com/BTL-IT3180/gearloop/commit/dc3f735f463b024bc97aedaafd5b0a72672f5ccd) | [squash PR #217](https://github.com/BTL-IT3180/gearloop/pull/217) |
| [dcf19ea](https://github.com/BTL-IT3180/gearloop/commit/dcf19ea969ea4e067d166a9a7d1a193060dd4307) | [squash PR #233](https://github.com/BTL-IT3180/gearloop/pull/233) |
| [df11fa4](https://github.com/BTL-IT3180/gearloop/commit/df11fa4c3d43d13ad6e5e2cc04500d4d536e2ba1) | [squash PR #216](https://github.com/BTL-IT3180/gearloop/pull/216) |
| [e77497e](https://github.com/BTL-IT3180/gearloop/commit/e77497eb59e400192e613cc6b54214349ff7453c) | [squash PR #214](https://github.com/BTL-IT3180/gearloop/pull/214) |
| [e7b9196](https://github.com/BTL-IT3180/gearloop/commit/e7b9196cbd1792d6d3b1828eb1e5a15f9b291270) | [squash PR #185](https://github.com/BTL-IT3180/gearloop/pull/185) |
| [e8b2774](https://github.com/BTL-IT3180/gearloop/commit/e8b277459fb8f34a63e956c13fe611489600c3af) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [ec82808](https://github.com/BTL-IT3180/gearloop/commit/ec8280800cf368b3865d148ec4a6eb933d313147) | [squash PR #182](https://github.com/BTL-IT3180/gearloop/pull/182) |
| [ede98f5](https://github.com/BTL-IT3180/gearloop/commit/ede98f589668f50f19e0542712fbb9c4fc87bdc8) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [f395949](https://github.com/BTL-IT3180/gearloop/commit/f395949a3d175b929c9fdc3ce3bf0e43252e7ab3) | [squash PR #196](https://github.com/BTL-IT3180/gearloop/pull/196) |
| [f4ed563](https://github.com/BTL-IT3180/gearloop/commit/f4ed563086b28d5a0031951ec76893207d9041be) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [f554144](https://github.com/BTL-IT3180/gearloop/commit/f5541442e0acec9e3be55e49bff296900f10773d) | [squash PR #216](https://github.com/BTL-IT3180/gearloop/pull/216) |
| [f6a742c](https://github.com/BTL-IT3180/gearloop/commit/f6a742c65fd25905d401618bf10f04f400c08872) | [squash PR #197](https://github.com/BTL-IT3180/gearloop/pull/197) |
| [f827912](https://github.com/BTL-IT3180/gearloop/commit/f8279122231c92f0e5792a03d86a6ba8e8f4122c) | [squash PR #230](https://github.com/BTL-IT3180/gearloop/pull/230) |
| [f9ac296](https://github.com/BTL-IT3180/gearloop/commit/f9ac2963850ed5537eeebb2deaecf4c8e9f643fc) | [squash PR #252](https://github.com/BTL-IT3180/gearloop/pull/252) |
| [fac0545](https://github.com/BTL-IT3180/gearloop/commit/fac0545275f361f7736657fed2e632c3860ed98e) | [squash PR #219](https://github.com/BTL-IT3180/gearloop/pull/219) |
| [fb85001](https://github.com/BTL-IT3180/gearloop/commit/fb85001b8830a178ef0f411eac9142d901c9b5c2) | [squash PR #182](https://github.com/BTL-IT3180/gearloop/pull/182) |
| [fba44a7](https://github.com/BTL-IT3180/gearloop/commit/fba44a7785428517744649d384a2addcd60fcfb1) | [squash PR #251](https://github.com/BTL-IT3180/gearloop/pull/251) |
| [fef3acd](https://github.com/BTL-IT3180/gearloop/commit/fef3acd119e529063b4da046c09c10af7bd0c7fa) | [squash PR #239](https://github.com/BTL-IT3180/gearloop/pull/239) |
| [ff331f7](https://github.com/BTL-IT3180/gearloop/commit/ff331f7719d4d9dbea0801bb250cd5dd40a751d3) | [squash PR #219](https://github.com/BTL-IT3180/gearloop/pull/219) |

</details>

## 6. Tái lập và trạng thái nghiệm thu

```sh
git ls-remote origin 'refs/heads/*' 'refs/tags/*' 'refs/pull/*/head'
git fetch origin '+refs/heads/*:refs/snapshot/heads/*' '+refs/tags/*:refs/snapshot/tags/*' '+refs/pull/*/head:refs/snapshot/pull/*/head'
python3 git_contributions.py /duong-dan/gearloop snapshot-272.json > bao-cao-272.md
```

Nếu cần kiểm tra Git gốc, chỉ lưu kết quả lệnh dưới đây ở nơi riêng tư (không đưa lên GitHub):

```sh
umask 077
git log --all --no-merges --use-mailmap --numstat --format='%aI%x09%H%x09%an%x09%ae%x09%aN%x09%aE%x09%s' > /tmp/272-raw-private.tsv
```

Nhánh đã xóa không còn PR ref, hoặc object không truy cập được, không nằm trong tập. Số liệu chỉ cố định với snapshot này. Chờ chủ tài khoản xác nhận ánh xạ riêng và người kiểm tra độc lập đối chiếu; chưa đóng #272.
