# Phụ lục bổ sung cho báo cáo cuối kỳ

> Phụ lục này bổ sung phân tích theo schema SQL hiện tại, giữ nguyên nội dung các giai đoạn đã nộp. Số liệu hiệu năng chỉ được kết luận sau khi chạy trên SQL Server và lưu kết quả đo.

## 1. Phụ thuộc hàm và chuẩn hóa

Sơ đồ thực thể, khóa chính/khóa thay thế và các quan hệ theo DDL được ghi tại [`DATABASE_DESIGN.md`](../architecture/DATABASE_DESIGN.md). Phần dưới đây nêu các phụ thuộc đã đối chiếu và giới hạn phạm vi kết luận.

| Quan hệ | Khóa và phụ thuộc hàm chính | Nhận xét |
|---|---|---|
| `THUC_DON` | `MA_THUCDON → TEN_THUCDON, MA_CHINHANH`; ràng buộc `UNIQUE(MA_CHINHANH, TEN_THUCDON)` tạo khóa ứng viên thay thế | Mỗi thực đơn chỉ lưu tên và chi nhánh một lần. Hai định danh đều xác định toàn bộ thuộc tính, nên quan hệ đạt BCNF theo các phụ thuộc đã nêu. |
| `CHI_TIET_THUC_DON` | Khóa chính `(MA_THUCDON, MA_MON)` | Là quan hệ kết hợp nhiều-nhiều, không có thuộc tính không khóa để lặp hoặc phụ thuộc bộ phận; đạt BCNF. |
| `UU_DAI` | `MA_UD → TEN_UD, GIAMGIA, DIEUKIEN, NGAY_BD, NGAY_KT` | Nội dung chương trình ưu đãi chỉ lưu một lần, không lặp theo từng thẻ; đạt BCNF theo phụ thuộc nghiệp vụ đã xác định. |
| `THE_UU_DAI` | Khóa chính `(MA_UD, MA_THE)` | Chỉ biểu diễn việc gán ưu đãi cho thẻ; không lưu lại các thuộc tính mô tả ưu đãi; đạt BCNF. |
| `CHI_TIET_PHIEU` / `CHI_TIET_DON_HANG_ONLINE` | Mỗi khóa chính `(MA_PHIEU, MA_MON)` / `(MA_DONHANG, MA_MON)` xác định `SO_LUONG, DON_GIA_TAI_DAT` | Giá tại thời điểm đặt là sự kiện lịch sử của dòng giao dịch, không phụ thuộc giá hiện tại trong `MON_AN`. |

Việc tách đầu thực đơn khỏi danh sách món loại bỏ lặp tên/chi nhánh ở mỗi món. Việc tách `UU_DAI` khỏi `THE_UU_DAI` loại bỏ lặp mô tả ưu đãi cho mỗi thẻ. Hai phân rã giữ khóa liên kết, nhờ vậy có thể ghép lại thông tin thực đơn–món và ưu đãi–thẻ mà không cần chép thuộc tính mô tả sang bảng kết hợp.

Nhận xét BCNF ở bảng trên chỉ áp dụng cho các quan hệ và phụ thuộc được liệt kê; không suy rộng thành khẳng định mọi bảng trong hệ thống đều BCNF nếu chưa phân tích đầy đủ phụ thuộc nghiệp vụ của từng bảng.

## 2. Toàn vẹn dữ liệu và giá trị lịch sử

- Khóa chính/khóa ngoại duy trì định danh và quan hệ giữa khách hàng, nhân viên, đơn hàng, phiếu đặt, hóa đơn, thực đơn và món ăn.
- `CHECK` bảo vệ miền giá, số lượng, điểm, trạng thái và nguồn hóa đơn; chỉ mục unique có lọc áp dụng tính duy nhất cho các giá trị có dữ liệu.
- `DON_GIA_TAI_DAT` lưu đơn giá tại thời điểm phát sinh cho mỗi dòng phiếu/đơn. Vì schema cũ chưa có giá lịch sử, migration `MIGRATION/001_HISTORICAL_PRICES.sql` điền các dòng cũ bằng giá danh mục hiện có khi chạy; giá đã có được giữ nguyên và migration có thể chạy lại. Các dòng mới lưu đúng giá khi thêm. Trigger tổng hóa đơn và procedure tra cứu dùng giá chốt nên cập nhật danh mục không viết lại lịch sử.
- Trigger làm việc theo tập dòng thông qua `inserted` và `deleted`; tổng tiền, điểm thành viên và trạng thái tài xế được tính cho cả lô thay đổi, không giả định một câu lệnh chỉ tác động một dòng.
- `SP_ThemUuDai` đặt thao tác tạo ưu đãi và gán thẻ trong một transaction có rollback khi lỗi. Luồng checkout của web dùng transaction `SERIALIZABLE` cùng khóa đọc giá để đơn hàng lấy một mức giá nhất quán.

## 3. Cơ sở chọn chỉ mục

Ba chỉ mục thử nghiệm ghép cột lọc bằng nhau ở đầu khóa với cột ngày dùng khoảng thời gian. Các cột `INCLUDE` phục vụ phần kết quả mà không làm tăng độ rộng khóa tìm kiếm.

| Truy vấn | Khóa ứng viên | Cột phủ |
|---|---|---|
| Lịch sử đơn theo khách và ngày | `(MA_KH, NGAY_DAT)` | `TRANGTHAI, MA_TAIXE` |
| Tổng tiền hóa đơn theo chi nhánh và khoảng ngày | `(MA_CHINHANH, NGAY_LAP)` | `TONG_TIEN, GIAM_GIA` |
| Đánh giá theo khách và ngày | `(MA_KH, NGAY_DANHGIA)` | `DIEMPHUCVU, DIEMCHINHANH` |

`index.sql` chạy cùng truy vấn trước/sau khi tạo chỉ mục và bật `STATISTICS IO/TIME`. Kết quả đo local trên Azure SQL Edge được ghi riêng dưới đây; chưa có kết quả tương đương trên SQL Server đầy đủ của môi trường triển khai.

### Kết quả đo local ngày 18/12/2026

| Truy vấn | Logical reads trước → sau | Giảm | CPU trung vị ms | Elapsed trung vị ms | Kế hoạch thực thi |
|---|---:|---:|---:|---:|---|
| Đơn theo khách/ngày | 1.570 → 3 | 99,8% | 11 → <1 | 11 → <1 | Clustered scan + sort → covering index seek |
| Doanh thu theo chi nhánh/ngày | 1.113 → 45 | 96,0% | 14 → 4 | 14 → 4 | Clustered scan + hash aggregate → index seek + stream aggregate |
| Đánh giá theo khách/ngày | 2.253 → 3 | 99,9% | 12 → <1 | 11 → <1 | Clustered scan + sort → covering index seek |

Đo năm lượt cho mỗi truy vấn trên 100.000 đơn online, 100.000 hóa đơn và 100.000 đánh giá; từng truy vấn dùng khóa có nhiều dữ liệu và cửa sổ một năm gần nhất trong bảng tương ứng. `<1 ms` là số liệu làm tròn của `STATISTICS TIME`, không có nghĩa truy vấn miễn phí. Sáu actual execution plan và số liệu từng lượt được lưu tại `../../output/benchmark/2026-12-18-sql-edge/`. Engine là Azure SQL Edge Developer 15.0.2000.1574 ARM64; logical reads và thay đổi operator hỗ trợ lựa chọn index cho dữ liệu này, còn thời gian đo không đại diện SLA hoặc hiệu năng SQL Server production.

## 4. Phạm vi đánh giá

Schema lõi có 18 bảng nghiệp vụ; sau khi cài web có 20 bảng, 70 stored procedure, 11 trigger và 31 khóa ngoại. Ứng dụng bổ sung xác thực, phân quyền theo vai trò/chi nhánh và giao dịch đặt hàng. Email xác minh/đặt lại mật khẩu, thanh toán, hãng giao hàng, giám sát vận hành và quy trình khôi phục sự cố chưa được cấu hình; các phần đó cần thông tin nhà cung cấp và chính sách của đơn vị triển khai.

## 5. Bổ sung sau rà soát luồng web

- Danh sách đơn chọn trang đơn hàng trước rồi mới ghép dòng món. Giới hạn số đơn vì vậy không cắt bớt các món của một đơn nhiều dòng.
- Bộ lọc báo cáo tuần lấy 7 ngày đến hôm nay; bộ lọc tháng lấy từ ngày đầu tháng hiện tại đến hôm nay. SQL Server tự xác định ngày theo `GETDATE()`, chuỗi biểu đồ có đủ ngày không phát sinh hóa đơn và tránh lệch ngày khi máy web/database ở múi giờ khác nhau.
- Ngày đặt bàn được kiểm tra đúng ngày lịch và giờ hợp lệ trước khi gửi SQL. Đơn hàng giới hạn 30 món khác nhau, tối đa 50 phần mỗi món; giao diện áp dụng cùng giới hạn với API.
- Ngày trên đơn, lịch đặt và biểu đồ hiển thị như ngày lịch, không tự thêm giờ 00:00. Mốc tối thiểu của form đặt bàn và tên file tải xuống dùng ngày địa phương.
- Chỉ số khách mới của nhân viên chi nhánh được giới hạn ở khách tạo tài khoản trong tháng và có đơn/phiếu đặt tại chính chi nhánh đó; không gửi số tổng toàn hệ thống xuống workspace chi nhánh.
- `AUDIT/001_data_integrity.sql` cung cấp truy vấn chỉ đọc để đối chiếu giá/số lượng, nguồn hóa đơn và tổng đầu hóa đơn với chi tiết. Audit đã chạy trên Azure SQL Edge local và cho 0 vi phạm; chưa được chạy trên SQL Server đầy đủ của môi trường triển khai.
- `MIGRATION/002_rating_constraints.sql` thêm CHECK cho năm tiêu chí điểm và dừng nếu dữ liệu cũ ngoài thang 1–5. Schema mới có cùng CHECK trong DDL; trigger vẫn giữ thông báo lỗi nghiệp vụ.
- `THEM_HOADON` tính tổng từ các dòng đã chốt giá dưới khóa cập nhật, từ chối dòng thiếu giá/nguồn chưa có món, rồi kiểm tra giảm giá trong transaction. `web/sql/002_invoice_branch_integrity.sql` kiểm tra dữ liệu hiện có trước khi cài trigger đồng nhất chi nhánh hóa đơn với đơn/phiếu.
- `MON_AN.GIA`, tên, mô tả và trạng thái là danh mục dùng chung toàn hệ thống. Giao diện chi nhánh chỉ xem danh mục; API chỉ cho manager toàn hệ thống thay đổi, nên quyền không phụ thuộc vào việc ẩn nút ở trình duyệt.
- API đăng ký nhận email tối đa 254 ký tự, khớp với cột sau migration; giá trị trước đó giới hạn 100 ký tự dù form nhận 254.
- `DOANH_THU` vẫn là bảng tổng hợp mẫu riêng, không tự đồng bộ với `HOA_DON`; báo cáo web dùng `HOA_DON` làm nguồn tổng tiền và chỉ mục đề xuất cũng bám theo nguồn đó.

## 9. Bổ sung sau rà soát mã nguồn và SQL

- Chuỗi dịch giao diện được tách thành ba bundle Việt/Anh/Nhật, còn `i18n.js` chỉ giữ logic chọn locale, nội dung động và tiền tệ. Mã JavaScript đã qua kiểm tra cú pháp; kiểm tra logic đổi locale, dịch nội dung món và chọn VND/EUR/JPY chạy đạt. Web server vẫn được giữ dừng.
- Bộ SQL hiện khai báo 70 procedure và 15 trigger. Procedure/trigger được cập nhật bằng `ALTER` sau khi tạo stub nếu thiếu, để chạy lại không drop đối tượng hay xóa quyền. Sequence sinh thẻ/khách/món/đơn/phiếu/thực đơn bị giới hạn theo định dạng mã và không tự quay vòng.
- Khóa và giá chụp tại thời điểm đặt của dòng chi tiết không thể bị sửa bằng `UPDATE`; muốn thay món trước hóa đơn cần xóa dòng và thêm lại để ghi giá mới.
- Các migration mới bảo vệ cập nhật chi nhánh ở cả hóa đơn lẫn nguồn; tổng đơn online được tính từ chi tiết cả khi tiêu đề bị sửa trực tiếp. Migration khóa ngoại nhân viên thay đổi trong transaction; migration giá lịch sử tránh lặp drop/add constraint sau khi cột đã được chốt. Các cột được thêm trước transaction vẫn có thể chạy tiếp an toàn nếu lần đầu bị gián đoạn.
- Kiểm tra source trong lượt này xác nhận context database, số khai báo procedure/trigger và không còn drop procedure/trigger. Kết nối chỉ đọc tới database local không tới được server (`ESOCKET`), nên các migration SQL mới chưa được chạy lại; số liệu benchmark và audit trước đó không xác nhận phiên bản mới. Xem [`SQL_AUDIT.md`](../audits/SQL_AUDIT.md) để biết chính xác thứ tự cần chạy lại và phạm vi còn mở.
- Project vẫn cần người triển khai kiểm tra trên SQL Server mục tiêu, workload đồng thời, HTTPS, email xác minh/đặt lại mật khẩu, thanh toán, giao hàng, backup/restore và giám sát trước khi vận hành cho khách thật. Không thể gán điểm 10/10 tuyệt đối nếu các bằng chứng và tích hợp ngoài project chưa được nghiệm thu.

## 6. Ma trận hoàn tất theo góc nhìn

| Góc nhìn | Đã có trong project | Bằng chứng còn cần để chốt nghiệm thu |
|---|---|---|
| Mô hình dữ liệu và chuẩn hóa | Sơ đồ 18 bảng lõi + 2 bảng tài khoản/phiên; PK/FK, khóa ứng viên và phạm vi chuẩn hóa trong `DATABASE_DESIGN.md` | Đối chiếu phụ thuộc nghiệp vụ với đề cương và xác nhận đầy đủ từng quan hệ với giảng viên |
| Toàn vẹn và nghiệp vụ | PK/FK/CHECK, giá snapshot, trigger theo tập dòng, transaction; audit trên database mẫu không có vi phạm | Chạy lại trên SQL Server edition triển khai và giữ quy trình đối soát cho các dòng lịch sử chưa rõ nguồn |
| SQL nâng cao | Stored procedure, trigger, CTE, transaction, isolation level; kiểm tra rollback và tổng đơn trên Azure SQL Edge local | Xác nhận hành vi đồng thời và khác biệt engine trên SQL Server triển khai |
| Chỉ mục và hiệu năng | Ba index có số đo năm lượt cùng actual plan trước/sau; số liệu chi tiết lưu trong `../../output/benchmark/` | Lặp lại trên đúng edition/hạ tầng production và workload thật trước khi cam kết SLA |
| Luồng web và giao diện | Login MANAGER, dashboard, menu, đơn, đặt bàn, báo cáo đều trả 200 trên local; thử truy cập chi nhánh khác trả 403; dashboard hiển thị ngày hoạt động mới nhất | Rà trực quan các màn hình và thiết bị sau khi đổi quyền DB; thử thao tác ghi trên môi trường staging |
| Bảo mật và quyền riêng tư | Hash mật khẩu, session HttpOnly, kiểm tra nguồn mutation, truy vấn tham số, giới hạn đăng nhập; role SQL thu hẹp về quyền bảng/sequence; production guard kiểm tra config và quyền database (chưa chạy trên hạ tầng thật) | Dùng HTTPS thật, secrets manager, xoay khóa, giám sát, sao lưu/khôi phục và rà pháp lý quyền riêng tư |
| Đa ngôn ngữ và tiền tệ | Giao diện Việt/Anh/Nhật; VND/EUR/JPY hiển thị, quy đổi tham khảo, đơn hàng lưu VND | Các bản dịch nội dung menu mới cần được biên tập; cần người bản ngữ duyệt trước khi phát hành |
| Báo cáo | Giữ nội dung các giai đoạn; đã có số đo và actual plan local cùng giới hạn môi trường | Đối chiếu rubric môn học chính thức và bổ sung kết quả từ SQL Server triển khai |

Project có bằng chứng thực thi trên database local và kết quả đo index thay vì chỉ mô tả trong source. Không thể bảo đảm điểm 10/10 khi chưa đối chiếu rubric chính thức; cũng chưa thể gọi là production-ready cho đến khi cấu hình hạ tầng, dịch vụ email/thanh toán/giao hàng, chính sách dữ liệu và môi trường SQL Server mục tiêu được cung cấp.

## 7. Rà soát mã nguồn và giao diện ngày 17/12/2026

- Trước khi tạo cấu hình local ngày 18/12, API phân biệt database chưa cấu hình với database tạm thời mất kết nối; trường hợp thiếu cấu hình không hiện nút thử lại vô ích. Trạng thái lúc đó được thay thế bởi kết quả runtime ở Mục 8.
- Đăng nhập dùng một lượt `scrypt` giả khi email không tồn tại để giảm chênh lệch thời gian có thể dùng dò email. URL request được phân tích trong vùng xử lý lỗi; request URI sai định dạng trả `400 BAD_REQUEST` thay vì làm lỗi thoát khỏi handler.
- Đăng xuất luôn hết hạn cookie phía trình duyệt, kể cả khi SQL Server lỗi; khi database hoạt động, API đồng thời thu hồi session phía server. Nếu SQL lỗi thì việc thu hồi server-side vẫn cần kết nối lại để kiểm tra trạng thái.
- Rate limiter đăng nhập có dọn bộ nhớ định kỳ và giới hạn số khóa trong bộ nhớ. Rà soát source không thấy đường SQL injection hoặc vượt quyền chi nhánh trong các tuyến API đã xem; đây không thay thế kiểm thử phân quyền khi database đã có dữ liệu.
- Kiểm tra cú pháp JavaScript bằng `node --check` đã qua. Đối chiếu tĩnh 309 khóa dịch được khai báo và sử dụng cho thấy không thiếu khóa ở ba locale Việt, Anh, Nhật.
- Chuyển locale trực tiếp trên trình duyệt thử nghiệm đã xác nhận tiêu đề, CTA, thông báo thiếu database và lựa chọn tiền tệ đổi đúng theo Việt/VND, Anh/EUR, Nhật/JPY. Đây là quy đổi hiển thị; thanh toán vẫn bằng VND.
- Rà tương phản cho các cặp chữ/nền chính sau chỉnh màu: nội dung phụ trên nền sáng 5.2:1, placeholder 5.1:1, nút chính và trạng thái hover 5.2:1 / 4.7:1; trạng thái đơn trên nền nhạt đạt ít nhất 5.0:1. Đây là các cặp đại diện, không phải chứng nhận WCAG tự động cho toàn bộ tổ hợp giao diện.
- Chrome headless đã chụp trang giới thiệu ở 1440×1000 và mô phỏng đúng viewport 390×844. Đã sửa header điện thoại bị tràn; sau sửa `scrollWidth` bằng 390px. Các API workspace được kiểm tra khi database local khả dụng ở Mục 8.
- Smoke check HTTP: health trả đúng 503 khi chưa có cấu hình; Host sai không làm server dừng; URI phần trăm sai định dạng trả 400.
- Ngày 17/12 chưa có SQL Server hoặc thông tin kết nối trong workspace nên khi ấy chưa chạy được migration, trigger, stored procedure hay audit. Kết quả thực thi sau đó được ghi riêng, không suy diễn từ kiểm tra source.

Các kiểm tra ngày 17/12 là rà soát source; database và benchmark local được thực hiện sau đó như ghi dưới đây.

## 8. Kiểm chứng runtime và benchmark ngày 18/12/2026

- Database `QuanLyNhaHang` được dựng lại với 20 bảng sau migration, 70 stored procedure, 11 trigger và 31 khóa ngoại. Dữ liệu mẫu có 15 chi nhánh, 100.000 khách, 300 nhân viên, 30 món, 100.000 phiếu đặt, 100.000 đơn online, 100.000 hóa đơn và 100.000 đánh giá.
- `AUDIT/001_data_integrity.sql` trả 0 vi phạm cho giá/số lượng chi tiết, loại/nguồn hóa đơn, điểm đánh giá, chi nhánh hóa đơn so với nguồn, tổng tiền hóa đơn so với chi tiết và tổng đầu đơn online so với chi tiết.
- Trên Azure SQL Edge Developer 15.0.2000.1574 ARM64, HTTP health và public home trả 200; trang công khai đọc được 15 chi nhánh/6 món nổi bật. Tài khoản MANAGER đăng nhập được; session, danh mục món, đơn, đặt bàn, dashboard và báo cáo trả 200. Truy vấn sang chi nhánh ngoài phạm vi trả `403 BRANCH_FORBIDDEN`.
- Role `hana_web_role` được giới hạn quyền theo bảng và sequence trong `web/sql/005_web_role_permissions.sql`; API smoke sau khi áp dụng quyền hẹp vẫn thành công. Ba covering index trong migration 004 được đo qua năm lượt cùng actual plan; bảng kết quả, raw readings và sáu plan nằm ở `../../output/benchmark/2026-12-18-sql-edge/`.
- Chế độ production từ chối cấu hình thiếu HTTPS origin, thiếu SQL config, tắt mã hóa hoặc tin chứng chỉ tự ký. Kết nối DB production còn kiểm tra login không thuộc `sysadmin`/`securityadmin`/`db_owner`/`db_ddladmin`/`db_securityadmin`, không có `ALTER`/`CONTROL` schema `dbo`, và là thành viên `hana_web_role`. Guard này mới được rà source; chưa được chạy trên máy chủ production.
- Thêm `web/Dockerfile` và `web/compose.production.yaml`: Node 22 non-root, filesystem chỉ đọc, bỏ Linux capabilities, giới hạn tài nguyên, health check có xác nhận DB và SQL password mount bằng Docker secret. Cấu hình này chưa được build/deploy trên hạ tầng cloud; vẫn cần smoke trên staging.
- Dữ liệu giao dịch mẫu mới nhất là 22/12/2024 nên KPI tuần hiện tại năm 2026 đúng là 0. Dashboard đã thêm ngày giao dịch gần nhất để người xem nhận biết dữ liệu cũ; các ngày lịch sử không bị đổi giả thành dữ liệu mới.
- Có 50.094 đơn online và 49.906 phiếu đặt chưa gắn chi nhánh vì không có hóa đơn nguồn để khôi phục. Dữ liệu nhân viên phụ trách không nhất quán với chi nhánh hóa đơn, nên không tự suy đoán chi nhánh cho các dòng này; cần đối chiếu nguồn nhập ban đầu trước khi phân công.
- Kết quả trên là kiểm chứng tích hợp local, không phải nghiệm thu trên SQL Server production. Các dịch vụ email xác minh/đặt lại mật khẩu, thanh toán và giao hàng, vận hành sao lưu/khôi phục, cũng như rà dịch thuật bởi người bản ngữ vẫn cần được cấu hình và kiểm tra trong staging trước khi mở cho khách thật.
