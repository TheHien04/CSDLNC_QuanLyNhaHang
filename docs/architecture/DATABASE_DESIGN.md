# Thiết kế dữ liệu Hana Sushi

Tài liệu này mô tả schema trong `Quan_li_nha_hang.sql` và phần mở rộng ứng dụng trong `web/sql/001_application.sql`. Đây là đối chiếu với DDL hiện tại, không thay thế rubric hay xác nhận đã chạy trên SQL Server.

## 1. Sơ đồ quan hệ

```mermaid
erDiagram
  KHACH_HANG o|--o| THE_THANH_VIEN : owns
  NHAN_VIEN o|--o{ THE_THANH_VIEN : issues
  UU_DAI ||--o{ THE_UU_DAI : assigned
  THE_THANH_VIEN ||--o{ THE_UU_DAI : receives
  KHACH_HANG o|--o{ PHIEU_DAT : books
  NHAN_VIEN o|--o{ PHIEU_DAT : serves
  PHIEU_DAT ||--o{ CHI_TIET_PHIEU : contains
  MON_AN ||--o{ CHI_TIET_PHIEU : selected
  KHACH_HANG o|--o{ DON_HANG_ONLINE : places
  TAI_XE o|--o{ DON_HANG_ONLINE : delivers
  CHI_NHANH o|--o{ DON_HANG_ONLINE : fulfills
  DON_HANG_ONLINE ||--o{ CHI_TIET_DON_HANG_ONLINE : contains
  MON_AN ||--o{ CHI_TIET_DON_HANG_ONLINE : selected
  DON_HANG_ONLINE o|--o| HOA_DON : invoiced
  PHIEU_DAT o|--o| HOA_DON : invoiced
  CHI_NHANH o|--o{ HOA_DON : records
  CHI_NHANH ||--o{ THUC_DON : offers
  THUC_DON ||--o{ CHI_TIET_THUC_DON : lists
  MON_AN ||--o{ CHI_TIET_THUC_DON : listed
  CHI_NHANH o|--o{ NHAN_VIEN : employs
  BO_PHAN o|--o{ NHAN_VIEN : groups
  NHAN_VIEN o|--o{ NHAN_VIEN : manages
  CHI_NHANH o|--o{ DOANH_THU : summarizes
  KHACH_HANG ||--o{ DANH_GIA : writes
  CHI_NHANH o|--o{ DANH_GIA : about
  TAI_XE o|--o{ DANH_GIA : about
  MON_AN o|--o{ DANH_GIA : about
  KHACH_HANG o|--o| APP_ACCOUNT : authenticates
  NHAN_VIEN o|--o| APP_ACCOUNT : authenticates
  APP_ACCOUNT ||--o{ APP_SESSION : opens
```

`o|` thể hiện khóa ngoại tùy chọn; các cột chi nhánh trên đơn online và phiếu đặt được thêm bởi migration web. Một hóa đơn có đúng một nguồn theo `CK_HOADON_NGUON_LOAI`; hai chỉ mục unique có lọc giới hạn mỗi nguồn tối đa một hóa đơn.

## 2. Khóa và quan hệ kết hợp

| Nhóm | Khóa chính / khóa thay thế | Vai trò |
|---|---|---|
| Khách và thành viên | `KHACH_HANG(MA_KH)`; `THE_THANH_VIEN(MA_THE)`; unique lọc trên `THE_THANH_VIEN(MA_KH)` | Mỗi khách có tối đa một thẻ. |
| Ưu đãi | `UU_DAI(MA_UD)`; `THE_UU_DAI(MA_UD, MA_THE)` | Tách dữ liệu ưu đãi khỏi việc gán ưu đãi cho thẻ. |
| Thực đơn | `THUC_DON(MA_THUCDON)`; unique `(MA_CHINHANH, TEN_THUCDON)`; `CHI_TIET_THUC_DON(MA_THUCDON, MA_MON)` | Mỗi thực đơn thuộc một chi nhánh; món và thực đơn là quan hệ nhiều-nhiều. |
| Đặt món tại bàn | `PHIEU_DAT(MA_PHIEU)`; `CHI_TIET_PHIEU(MA_PHIEU, MA_MON)` | Một phiếu gồm nhiều món; mỗi món xuất hiện tối đa một dòng trên phiếu. |
| Đơn trực tuyến | `DON_HANG_ONLINE(MA_DONHANG)`; `CHI_TIET_DON_HANG_ONLINE(MA_DONHANG, MA_MON)` | Tách đầu đơn khỏi các dòng món và số lượng. |
| Hóa đơn | `HOA_DON(MA_HOADON)`; unique lọc riêng trên `MA_DONHANG` và `MA_PHIEU` | Mỗi hóa đơn ghi đúng một nguồn phát sinh. |
| Nhân sự | `NHAN_VIEN(MA_NV)`; `MA_QUANLI` tự tham chiếu; khóa ngoại đến chi nhánh và bộ phận | Phản ánh cấu trúc quản lý và phân công. |
| Ứng dụng | `APP_ACCOUNT(ACCOUNT_ID)`, unique email chuẩn hóa và unique lọc trên `MA_KH`/`MA_NV`; `APP_SESSION(SESSION_ID)`, unique `TOKEN_HASH` | Một người có tối đa một tài khoản ứng dụng; session chỉ lưu hash token. |

## 3. Phụ thuộc hàm và chuẩn hóa

- Các bảng danh mục `UU_DAI`, `CHI_NHANH`, `BO_PHAN`, `MON_AN`, `TAI_XE`, `KHACH_HANG` và `NHAN_VIEN` lấy mã chính làm định danh; thông tin mô tả không bị lặp ở mỗi dòng liên kết. Nhận xét này dùng các phụ thuộc nghiệp vụ mã → thuộc tính mô tả.
- `THUC_DON`: `MA_THUCDON → TEN_THUCDON, MA_CHINHANH`; đồng thời unique `(MA_CHINHANH, TEN_THUCDON)` tạo khóa ứng viên. Theo các phụ thuộc này, mọi định thức đều là siêu khóa, nên quan hệ đạt BCNF.
- `THE_UU_DAI` và `CHI_TIET_THUC_DON` chỉ mang hai khóa ngoại trong khóa ghép, không chép lại thuộc tính mô tả từ hai phía; không có phụ thuộc bộ phận lên một phần khóa.
- `CHI_TIET_PHIEU` và `CHI_TIET_DON_HANG_ONLINE`: khóa ghép `(mã giao dịch, mã món)` xác định số lượng và `DON_GIA_TAI_DAT`. Giá chốt là thuộc tính của dòng giao dịch tại thời điểm đặt, khác với `MON_AN.GIA` là giá danh mục hiện hành.
- `THE_THANH_VIEN.MA_KH` có unique lọc, vì vậy khách hàng xác định tối đa một thẻ. `HOA_DON` có đúng một nguồn; unique lọc chống lập hai hóa đơn cho cùng một đơn/phiếu.
- `DANH_GIA` hiện có khóa chính ghép `(MA_DANHGIA, MA_KH)`. Chưa có quy tắc nghiệp vụ được xác nhận về “mỗi khách đánh giá một đơn/món một lần”, vì bảng không tham chiếu đơn hoặc dòng đơn; không tự thêm unique constraint cho giả định đó.
- Không tuyên bố toàn bộ schema đạt BCNF khi chưa chốt mọi phụ thuộc nghiệp vụ. Các bảng tổng hợp và bản ghi giao dịch được đánh giá theo vai trò thực tế, không gán chuẩn hóa chỉ dựa vào hình thức DDL.

## 4. Ràng buộc và dữ liệu lịch sử

- PK/FK duy trì định danh và quan hệ; `CHECK` giới hạn giá, số lượng, điểm, trạng thái, loại hóa đơn, khoảng ngày ưu đãi và mức giảm. `MIGRATION/002_rating_constraints.sql` bổ sung CHECK cho năm điểm đánh giá trên database đã tạo trước đó; trigger giữ vai trò thông báo lỗi nghiệp vụ khi thao tác qua trigger.
- Giá dòng đơn được chốt trong `DON_GIA_TAI_DAT`; migration `001_HISTORICAL_PRICES.sql` chỉ có thể điền dữ liệu cũ bằng giá danh mục hiện tại tại lúc chạy. Với dữ liệu cũ, đây là giá thay thế ước lượng theo catalog, không phải bằng chứng về giá lịch sử thật.
- `MON_AN.GIA`, tên, mô tả và trạng thái phục vụ đang là dữ liệu danh mục dùng chung. API chỉ cho quản lý toàn hệ thống sửa các trường này; người dùng theo chi nhánh được xem menu và vận hành đơn/đặt bàn trong phạm vi chi nhánh.
- `DOANH_THU` là bảng tổng hợp độc lập, không có khóa duy nhất chi nhánh-ngày và không được trigger đồng bộ với `HOA_DON`. Màn hình báo cáo dùng hóa đơn làm nguồn, không cộng lẫn hai bảng.
- `HOA_DON.MA_CHINHANH` được lưu cùng nguồn để lọc báo cáo. Procedure kiểm tra trùng chi nhánh khi nguồn có chi nhánh trong schema ứng dụng; các thao tác SQL trực tiếp vẫn phải được kiểm soát bằng quyền database và truy vấn audit.

## 5. Cài đặt và kiểm chứng

Với schema mới, chạy các bước dựng database và nạp dữ liệu theo `README.md`, sau đó chạy migration lịch sử và migration điểm. Với database đã có, chạy `MIGRATION/002_rating_constraints.sql` sau khi xem dữ liệu điểm; script từ chối thêm ràng buộc nếu tìm thấy điểm ngoài 1–5. Chạy `AUDIT/001_data_integrity.sql` để rà các quan hệ giá/số lượng/tổng tiền. Ngày 18/12/2026, schema, seed data, các migration web, trigger và stored procedure đã được nạp vào Azure SQL Edge Developer 15.0.2000.1574 ARM64; các kiểm tra audit không có vi phạm. Đây là bằng chứng chạy trên engine phát triển local, chưa thay cho nghiệm thu trên edition SQL Server triển khai.

Ba covering index đề xuất trong `index.sql` giảm logical reads trong phép đo local từ 1,570 xuống 3 cho lịch sử đơn, 1,113 xuống 45 cho doanh thu chi nhánh và 2,253 xuống 3 cho đánh giá. Actual plan, số đo năm lượt và giới hạn môi trường được lưu tại `../../output/benchmark/2026-12-18-sql-edge/`; không suy rộng thời gian đo local thành SLA production.
