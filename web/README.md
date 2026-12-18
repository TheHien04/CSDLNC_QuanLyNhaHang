# Hana Sushi

Trang public và workspace được tách theo trách nhiệm: `public-home.js` quản lý menu/chi nhánh công khai, `app.js` điều hướng các workspace, `i18n.js` xử lý locale/tiền tệ; từ điển VI/EN/JA nằm trong ba file `locale-*.js`. API và máy chủ tài nguyên ở `server.mjs`.

Hana Sushi gồm trang giới thiệu nhà hàng cho khách và workspace vận hành cho nhân viên/khách hàng, hỗ trợ Việt–Anh–Nhật. Thực đơn, giá, địa chỉ, giờ mở cửa và số liên hệ hiển thị trên trang khách lấy từ API Node.js và SQL Server; không có tài khoản mẫu hay dữ liệu nhà hàng giả.

## Yêu cầu

- Node.js 22 trở lên.
- SQL Server TCP/IP có thể truy cập từ máy chạy web.
- Database `QuanLyNhaHang` đã được tạo, nạp dữ liệu, chạy `MIGRATION/001_HISTORICAL_PRICES.sql`, cài trigger và stored procedure theo README ở thư mục gốc.

## Cài đặt

1. Chạy `sql/001_application.sql` trên `QuanLyNhaHang`. Migration bổ sung nhóm/mô tả món ăn, giờ và số khách cho phiếu đặt, tài khoản và phiên đăng nhập; backfill tổng đơn từ giá snapshot và chi nhánh từ hóa đơn nguồn. Giá lịch sử của các dòng đơn được thiết lập ở bước migration trong README gốc.
2. Chạy `sql/002_invoice_branch_integrity.sql`. Migration kiểm tra hóa đơn cũ trước khi cài trigger giữ chi nhánh hóa đơn đồng nhất với chi nhánh nguồn.
3. Chạy `sql/003_online_order_total_integrity.sql` để giữ tổng đơn online đồng bộ với các dòng món khi insert, update hoặc delete.
4. Tạo SQL Server login và database user `hana_app` bằng mật khẩu riêng do đơn vị triển khai quản lý. Không dùng `sa`.
5. Chạy `sql/004_performance_indexes.sql` để cài ba index có truy vấn benchmark hỗ trợ.
6. Chạy `sql/005_web_role_permissions.sql` bằng tài khoản DBA để role `hana_web_role` chỉ còn quyền bảng/sequence mà API cần. Script yêu cầu database user `hana_app` đã tồn tại và không tự tạo mật khẩu.
7. Cài dependency và tạo file cấu hình riêng:

   ```sh
   npm install
   cp .env.example .env
   ```

Chạy `npm run check` để kiểm tra cú pháp JavaScript trước khi chạy hoặc commit.

8. Sửa `.env` với host, cổng, tài khoản `hana_app` và **đúng origin** sẽ dùng để mở web. Không commit `.env`; không cấp cho tài khoản web quyền `sysadmin`, `db_owner` hoặc DDL.
9. Tạo tài khoản đăng nhập cho nhân viên đã có trong bảng `NHAN_VIEN`:

   ```sh
   npm run provision:staff
   ```

   Lệnh hỏi email, `MA_NV`, vai trò và mật khẩu; mật khẩu không hiện trên terminal. Khách hàng có thể tự tạo tài khoản ở trang đăng nhập.
10. Chạy ứng dụng:

   ```sh
   npm start
   ```

11. Mở `http://localhost:4173` nếu `.env` dùng origin mặc định.

## Bảo mật và dữ liệu

- Mật khẩu dùng `scrypt`; phiên đăng nhập dùng cookie `HttpOnly`, `SameSite=Strict`, token ngẫu nhiên được lưu dưới dạng SHA-256 trong SQL Server.
- API dùng truy vấn có tham số, giới hạn đăng nhập và kiểm tra quyền theo vai trò/chi nhánh. Không lưu mật khẩu hay session trong `localStorage`.
- Tài khoản `STAFF` phải thuộc một chi nhánh; API từ chối nhân viên chưa được gán chi nhánh. `MANAGER` không gán chi nhánh có quyền xem toàn hệ thống, còn manager được gán chi nhánh chỉ xem chi nhánh đó.
- Danh mục `MON_AN` có giá/trạng thái dùng chung toàn hệ thống; API chỉ cho manager không gắn chi nhánh thêm, sửa, ẩn hoặc xóa món. Giao diện chi nhánh ẩn thao tác sửa và nêu rõ lý do; API vẫn tự kiểm tra quyền.
- Procedure `THEM_HOADON` tính tổng từ các dòng đã chốt giá, không tin tổng tiền truyền bởi caller; thao tác nằm trong transaction. Trigger ứng dụng từ chối hóa đơn khác chi nhánh của nguồn khi đơn/phiếu đã có chi nhánh.
- Chỉ số khách mới tại workspace chi nhánh chỉ tính khách có đơn online hoặc phiếu đặt tại chi nhánh đó trong tháng; tài khoản nhân viên không nhận chỉ số tổng toàn hệ thống.
- `DB_ENCRYPT=true` bật mã hóa kết nối SQL Server. Chỉ bật `DB_TRUST_SERVER_CERTIFICATE=true` trong môi trường phát triển có chứng chỉ tự ký.
- Khi `NODE_ENV=production`, máy chủ từ chối khởi động nếu thiếu origin HTTPS, cấu hình SQL Server hoặc thông tin chứng chỉ an toàn; không cho dùng login `sa`/`dbo`. Ở lần kết nối database đầu tiên, ứng dụng cũng từ chối tiếp tục nếu user thuộc `sysadmin`, `securityadmin`, `db_owner`, `db_ddladmin`, `db_securityadmin`, có quyền `ALTER`/`CONTROL` schema `dbo`, hoặc chưa nằm trong `hana_web_role`.
- API đặt `Cache-Control: no-store`, chống nhúng khung và giới hạn quyền camera/microphone/vị trí; các tệp web có CSP cùng các header bảo vệ trình duyệt.
- Trang giới thiệu chỉ gọi API cùng nguồn để đọc menu và chi nhánh. Không tải analytics, quảng cáo, font, video nhúng hay pixel của bên thứ ba. Cookie `hana_session` chỉ được tạo sau khi đăng nhập; dùng `HttpOnly` và `SameSite=Strict`, đồng thời bật `Secure` ở production. Lựa chọn ngôn ngữ nằm trong `localStorage`, không phải cookie.
- Đơn online lưu chi tiết món và giá tại thời điểm đặt. Phiếu đặt món cũng lưu giá tại thời điểm thêm; sửa giá món trong danh mục không làm thay đổi hóa đơn/lịch sử cũ. Chạy migration giá lịch sử ở README gốc trước khi cài trigger và stored procedure. Phiếu đặt lưu giờ, số khách, chi nhánh, ghi chú và trạng thái.
- Bộ lọc báo cáo lấy 7 ngày gần nhất hoặc tháng hiện tại theo ngày của SQL Server; ngày không có hóa đơn vẫn xuất hiện với tổng bằng 0. Trang tổng quan và báo cáo cho phép đổi kỳ, đồng thời giới hạn danh sách đơn trước khi ghép các dòng món để không làm rơi chi tiết.
- Đặt bàn kiểm tra ngày lịch, giờ trong ngày, giờ mở cửa và số khách. Giỏ online giới hạn 30 món khác nhau, tối đa 50 phần/món; API áp dụng cùng giới hạn. Ngày lịch không hiển thị giờ giả 00:00.
- Máy chủ cần chạy sau HTTPS khi đưa ra Internet; đặt `NODE_ENV=production`, `APP_ORIGIN` bằng HTTPS origin thật và để `DB_TRUST_SERVER_CERTIFICATE=false`.
- Đặt `DB_ENCRYPT=true`, `DB_TRUST_SERVER_CERTIFICATE=false`, `DB_SERVER`, `DB_NAME`, `DB_USER` và `DB_PASSWORD` trong secret store của nền tảng triển khai. Không đưa `.env` hoặc mật khẩu vào Git.

## Phần cần cấu hình trước khi vận hành thực tế

Ứng dụng cần database, origin và tài khoản SQL Server do đơn vị triển khai cung cấp. Luồng gửi email xác minh/đặt lại mật khẩu, cổng thanh toán, tích hợp hãng giao hàng, giám sát vận hành/khôi phục sự cố và chính sách lưu trữ/riêng tư chính thức chưa được cấu hình trong project này; không có giao dịch nào được giả lập là đã thanh toán hoặc đã giao.

Sau khi cài các migration, có thể chạy `../AUDIT/001_data_integrity.sql` để xem các kiểm tra chỉ đọc về giá snapshot, số lượng và tổng tiền hóa đơn. Benchmark mẫu và execution plan local được lưu ở `../output/benchmark/2026-12-18-sql-edge/`; cần đo lại trên đúng edition SQL Server triển khai trước khi dùng làm cam kết hiệu năng.

## Ứng dụng web và trải nghiệm ngoại tuyến

- Web có manifest và service worker để trình duyệt tương thích có thể cài Hana như một ứng dụng. Service worker chỉ lưu HTML, CSS, JavaScript, ảnh thương hiệu và manifest.
- Bộ từ điển hiển thị được tách riêng thành `locale-vi.js`, `locale-en.js`, `locale-ja.js`; logic chọn ngôn ngữ và định dạng ở `i18n.js`. Cập nhật bộ locale thì tăng hậu tố `CACHE_NAME` để trình duyệt nhận đủ bundle mới.
- Các đường dẫn `/api/` luôn đi thẳng tới máy chủ. Phiên đăng nhập, menu, đơn hàng, đặt bàn, báo cáo và phản hồi ghi dữ liệu không được cache hoặc gửi lại khi có mạng; mọi thao tác cần API trực tiếp.
- Khi mất mạng, trang báo rõ dữ liệu trực tiếp chưa sẵn sàng. Trang dự phòng chỉ giải thích trạng thái kết nối, không giả lập đơn hàng hay số liệu.
- Dùng HTTPS khi triển khai; `http://localhost` được trình duyệt cho phép khi phát triển. Nếu thay đổi tập tài nguyên đã cache, tăng hậu tố `CACHE_NAME` trong `service-worker.js` để trình duyệt cài phiên bản mới.
- Các workspace có URL dạng `/#app/overview`, `/#app/menu`, `/#app/orders`, `/#app/reservations`, `/#app/analytics`, `/#app/browse`, `/#app/my-orders` và `/#app/bookings`. Liên kết khôi phục theo vai trò sau khi đăng nhập; nút Back/Forward của trình duyệt đi qua các màn hình đã mở.
- Chuyển cảnh dùng View Transitions API khi trình duyệt hỗ trợ và tắt theo `prefers-reduced-motion`; chức năng điều hướng vẫn chạy bình thường trên trình duyệt không hỗ trợ.
- Nhấn `⌘/Ctrl + K` để mở bảng thao tác nhanh; danh sách màn hình được giới hạn theo vai trò và hỗ trợ tìm kiếm, điều hướng bằng phím mũi tên/Enter. Trình quản lý toàn hệ thống có lối tắt thêm món.

## Đóng gói container production

Project có `Dockerfile` và `compose.production.yaml` để đóng gói Node.js 22 chạy non-root, filesystem chỉ đọc, bỏ toàn bộ Linux capabilities, giới hạn tài nguyên và mount mật khẩu SQL dưới dạng Docker secret. Container chỉ publish vào `127.0.0.1:4173`; đặt reverse proxy HTTPS trên host và chuyển tiếp tới cổng này. Database SQL Server nằm ngoài container web.

1. Tạo bản cấu hình riêng: `cp production.env.example production.env`; thay origin HTTPS và thông tin SQL thật. File `production.env` được Git bỏ qua.
2. Tạo file mật khẩu ngoài repository, không hiện mật khẩu trên màn hình:

   ```sh
   python3 -c 'import getpass,pathlib; p=pathlib.Path.home()/".config/hana/db-password"; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(getpass.getpass("SQL password: ")); p.chmod(0o600)'
   ```

3. Đặt `HANA_DB_SECRET_FILE` trong `production.env` thành đường dẫn tuyệt đối của file đó; `DB_USER` phải là SQL login riêng đã được gán role `hana_web_role` qua migration `005_web_role_permissions.sql`.
4. Chạy `docker compose --env-file production.env -f compose.production.yaml up --build -d`. Health check chỉ báo healthy khi API xác nhận kết nối database; proxy không được bỏ qua trạng thái lỗi.
5. Cấu hình TLS và redirect HTTP→HTTPS tại reverse proxy. Đường dẫn ngoài chỉ nên là HTTPS origin đã khai báo trong `APP_ORIGIN`; không publish cổng Node ra mạng công cộng.

Compose là cấu hình đóng gói tham khảo; chưa được triển khai hoặc thử tải trên nhà cung cấp cloud. Trước khi phát hành, vẫn cần kiểm tra TLS proxy, quyền SQL, backup/restore và dịch vụ email/thanh toán/giao hàng trên staging.
