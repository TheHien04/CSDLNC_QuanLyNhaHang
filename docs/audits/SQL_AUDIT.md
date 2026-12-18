# Rà soát bộ SQL

## Phạm vi hiện có

- Schema lõi khai báo 18 bảng nghiệp vụ, khóa chính, khóa ngoại, chỉ mục duy nhất và các `CHECK` quan trọng.
- `DATA/` chứa 17 script dữ liệu mẫu; cần nạp theo thứ tự trong `README.md` trên database mới. Đây là bộ dữ liệu benchmark lớn, không phải bộ nạp có thể chạy lặp.
- Email, số điện thoại và CCCD trong dữ liệu seed khách hàng/nhân viên/tài xế đã được chuyển thành giá trị test; email dùng miền `.invalid`, các số bắt đầu bằng `00`.
- `MIGRATION/` xử lý giá lịch sử, miền điểm đánh giá và khóa tự tham chiếu nhân viên.
- `SP/` có 70 stored procedure. `TRG/` cùng `web/sql/` khai báo 15 trigger sau các bổ sung hiện tại.
- `web/sql/` thêm tài khoản/phiên, chi nhánh, tổng đơn, index và role SQL. Schema web hoàn chỉnh có 20 bảng và 31 khóa ngoại theo lần dựng local trước đây.
- `index.sql` và `AUDIT/001_data_integrity.sql` phục vụ đo hiệu năng và rà dữ liệu; audit chỉ đọc.

## Sửa sau lần rà soát này

- Đồng bộ email khách hàng ở schema và procedure thành `VARCHAR(254)`, cùng giới hạn API.
- Sinh mã thẻ thành viên bằng sequence `THE#######`; sequence nối tiếp mã lớn nhất trong dữ liệu đã nạp, không quay vòng và báo lỗi khi cạn dải.
- Sequence khách hàng, món, đơn, phiếu và thực đơn bị giới hạn đúng độ dài mã; sequence thực đơn khởi tạo sau mã đang có.
- Procedure và trigger dùng mẫu tạo stub nếu chưa tồn tại rồi `ALTER`. Chạy lại không drop đối tượng hoặc xóa quyền đã cấp. `ANSI_NULLS` và `QUOTED_IDENTIFIER` được đặt tường minh.
- Migration nhân viên thay khóa ngoại trong transaction; migration giá lịch sử không drop/re-add constraint trên mỗi lần chạy thành công.
- Migration web nêu rõ điều kiện tiên quyết, không phân loại lại nhóm món đã chỉnh sau lần đầu, bảo vệ chi nhánh hóa đơn khi sửa cả nguồn lẫn hóa đơn, và đồng bộ tổng đơn khi chi tiết hoặc tiêu đề bị cập nhật trực tiếp.
- Dòng chi tiết giữ nguyên khóa và đơn giá snapshot sau khi tạo; procedure nghiệp vụ chỉ thay số lượng. Muốn đổi giá trước khi lập hóa đơn phải xóa dòng và thêm lại.
- Audit dữ liệu bổ sung kiểm tra khách thiếu thẻ thành viên và constraint bị tắt/chưa tin cậy.

## Cách triển khai

Chạy theo mục “Dựng database từ đầu” trong `README.md`. Không chạy lại `Quan_li_nha_hang.sql` trên database cần giữ dữ liệu; script dừng nếu database đã tồn tại. Nạp `DATA/` trước khi cài trigger để không phát sinh thẻ thành viên trùng hoặc cộng lại điểm lịch sử. Chỉ cấp quyền `hana_web_role` sau khi đã tạo SQL user, chạy migration web và tạo sequence thẻ.

Các script procedure/trigger có thể chạy lại để cập nhật định nghĩa. Dữ liệu trong `DATA/` không idempotent; chỉ nạp một lần vào database sạch. Migration giá cũ điền bằng giá danh mục hiện tại tại thời điểm chạy vì project không có lịch sử giá trước đó.

## Kết quả kiểm tra và giới hạn

Rà soát source xác nhận 70 khai báo `ALTER PROCEDURE`, 15 khai báo `ALTER TRIGGER`, không còn `DROP PROCEDURE`/`DROP TRIGGER` trong bộ cài; các script SQL đều đặt context `USE QuanLyNhaHang`. Kiểm tra cú pháp JavaScript và hành vi đổi ngôn ngữ/tiền tệ chạy đạt sau khi tách bundle locale.

Các thay đổi SQL mới trong lượt này chưa được áp dụng lại trên SQL Server: kết nối chỉ đọc tới database local không tới được server (`ESOCKET`), nên không chạy migration hay ghi dữ liệu. Vì vậy số đo/runtime cũ trong `../../output/benchmark/` và phụ lục báo cáo vẫn là bằng chứng của lần kiểm tra trước; cần chạy lại các bước SQL theo README, audit và kiểm tra giao dịch đồng thời trên SQL Server mục tiêu trước khi chốt nghiệm thu.

Project chưa thể được xem là sản phẩm production hoàn chỉnh chỉ bằng bộ script: xác minh/đặt lại mật khẩu qua email, cổng thanh toán, đối tác giao hàng, backup/restore và giám sát cần cấu hình từ đơn vị triển khai. Một số đơn/phiếu mẫu chưa có chi nhánh nguồn xác định; không nên tự gán chi nhánh khi chưa đối chiếu dữ liệu gốc.
