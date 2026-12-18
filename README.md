# Hana Sushi — Nền tảng quản lý nhà hàng

> Đồ án Cơ sở dữ liệu nâng cao · SQL Server · Node.js · Giao diện Việt / English / 日本語

Hana Sushi kết hợp cơ sở dữ liệu quản lý nhà hàng với website đặt món và workspace vận hành. Bộ mã nguồn gồm schema, dữ liệu mẫu, stored procedure, trigger, migration, kiểm tra toàn vẹn, API và giao diện responsive.

## Tổng quan

| Khu vực | Nội dung |
| --- | --- |
| Cơ sở dữ liệu | Quan hệ nhà hàng, khách hàng, món, thực đơn, đơn online, đặt bàn, hóa đơn và đánh giá |
| Tính toàn vẹn | PK/FK, CHECK, sequence, snapshot giá, trigger, transaction và audit chỉ đọc |
| Website | Trang công khai, tài khoản khách/nhân viên, menu, đơn hàng, đặt bàn, báo cáo và phân quyền theo vai trò/chi nhánh |
| Trải nghiệm | Việt–Anh–Nhật, hiển thị VND/EUR/JPY, responsive, keyboard navigation và hỗ trợ reduced motion |

Ảnh chụp giao diện thật sau khi chạy ứng dụng nằm trong [docs/screenshots](docs/screenshots/). Các ảnh không thay thế dữ liệu từ SQL Server.

## Cấu trúc repository

```text
.
├── AUDIT/                 Truy vấn kiểm tra dữ liệu, chỉ đọc
├── DATA/                  Dữ liệu khởi tạo theo từng bảng
├── MIGRATION/             Migration cho schema và dữ liệu hiện có
├── SP/                    Stored procedure theo nghiệp vụ
├── TRG/                   Trigger của cơ sở dữ liệu
├── docs/
│   ├── architecture/      Thiết kế quan hệ và chuẩn hóa
│   ├── audits/            Kết quả rà soát SQL và giới hạn kiểm chứng
│   ├── reports/           Báo cáo gốc, bản cập nhật và phụ lục
│   └── screenshots/       Ảnh giao diện web
├── web/
│   ├── sql/                Migration phục vụ API và tài khoản ứng dụng
│   ├── scripts/            Công cụ cấp tài khoản nhân viên
│   ├── public-home.js      Trạng thái menu/chi nhánh công khai
│   ├── app.js              Điều hướng và workspace ứng dụng
│   └── server.mjs          API Node.js và máy chủ tài nguyên tĩnh
├── output/benchmark/       Số đo và execution plan của lần benchmark đã ghi nhận
├── Project/                Tư liệu hình ảnh ban đầu của đồ án
├── Quan_li_nha_hang.sql    DDL schema lõi
└── index.sql               Kịch bản benchmark index
```

## Chạy website cục bộ

Yêu cầu Node.js 22 trở lên và SQL Server đã cài các script cần thiết. Thư mục `web/.env` là cấu hình riêng của máy; không commit file này.

```sh
cd web
npm ci
cp .env.example .env
```

Điền `DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` và `APP_ORIGIN` trong `.env`. Khi phát triển, origin mặc định là `http://localhost:4173`. Chỉ dùng SQL login riêng có role `hana_web_role`; không chạy ứng dụng bằng `sa` hoặc `dbo`.

```sh
npm run check
npm start
```

Mở <http://localhost:4173>. Không có cấu hình database thì trang công khai vẫn hiển thị, nhưng menu/chi nhánh, đăng nhập và workspace cần API kết nối SQL Server. Ứng dụng không dựng dữ liệu giao dịch giả để che trạng thái này.

### Tạo tài khoản nhân viên

Tài khoản nhân viên được gắn với nhân viên đã tồn tại trong database. Chạy `npm run provision:staff` trong `web/`; lệnh hỏi email, mã nhân viên, vai trò và mật khẩu, không hiện mật khẩu khi nhập. Khách hàng đăng ký từ trang đăng nhập.

## Dựng database

Chạy trên database thử nghiệm trước. Các file SQL dùng context `QuanLyNhaHang`; không tự xóa database cũ.

1. Chạy `Quan_li_nha_hang.sql` để tạo schema lõi.
2. Chạy các file trong `DATA/` theo thứ tự khóa ngoại: `BO_PHAN`, `MON_AN`, `CHI_NHANH`, `TAI_XE`, `NHAN_VIEN`, `KHACH_HANG`, `THE_THANH_VIEN`, `UU_DAI`, `PHIEU_DAT`, `CHI_TIET_PHIEU`, `THUC_DON`, `CHI_TIET_THUC_DON`, `DON_HANG_ONLINE`, `CHI_TIET_DON_HANG_ONLINE`, `HOA_DON`, `DANH_GIA`, `DOANH_THU`.
3. Cài `MIGRATION/001_HISTORICAL_PRICES.sql`, `002_rating_constraints.sql` và `003_employee_manager_delete_safety.sql` theo hướng dẫn trong từng file.
4. Chạy `TRG/QuanLyNhaHang_Triggers.sql`, sau đó chạy các file trong `SP/`.
5. Để bật website, chạy `web/sql/001_application.sql` đến `005_web_role_permissions.sql` theo thứ tự số. Tạo login/user ứng dụng bằng thông tin bí mật riêng trước migration cấp quyền.
6. Có thể chạy `AUDIT/001_data_integrity.sql` để kiểm tra chỉ đọc; chạy `index.sql` và `web/sql/004_performance_indexes.sql` theo hướng dẫn benchmark/index.

Danh sách phụ thuộc, quy tắc chạy lại và các trường hợp dữ liệu cần đối chiếu được ghi trong [SQL audit](docs/audits/SQL_AUDIT.md).

## Tài liệu và báo cáo

- [Thiết kế dữ liệu](docs/architecture/DATABASE_DESIGN.md)
- [SQL audit và phạm vi xác minh](docs/audits/SQL_AUDIT.md)
- [Phụ lục báo cáo cuối](docs/reports/REPORT_FINAL_APPENDIX.md)
- [Báo cáo các giai đoạn](docs/reports/original/)
- [PDF báo cáo đã cập nhật](docs/reports/updated/)
- [Hướng dẫn triển khai website](web/README.md)
- [Benchmark và execution plan](output/benchmark/2026-12-18-sql-edge/)

## Bảo mật và giới hạn triển khai

- `.env`, `production.env`, `node_modules`, log và thư mục tạm được Git bỏ qua. Chỉ commit các file mẫu `.env.example`; không điền giá trị bí mật vào đó.
- API dùng truy vấn tham số, `scrypt` cho mật khẩu, session cookie `HttpOnly`/`SameSite=Strict`, giới hạn đăng nhập và kiểm tra quyền ở phía server.
- Môi trường production yêu cầu HTTPS origin, SQL encryption và database user quyền tối thiểu. Xem [web/README.md](web/README.md) trước khi triển khai.
- Bộ mã chưa cấu hình email xác minh/đặt lại mật khẩu, cổng thanh toán hay đối tác giao hàng. Benchmark local không phải cam kết SLA; cần kiểm chứng trên hạ tầng đích.
- Các file trong `DATA/` là dữ liệu khởi tạo cho đồ án; không thay thế quy trình quản trị dữ liệu thật hoặc backup/restore.
- Email, số điện thoại và CCCD của khách hàng cùng số điện thoại nhân viên/tài xế trong seed là giá trị test; email dùng miền `.invalid`, số điện thoại và CCCD bắt đầu bằng `00`. Không dùng các giá trị này làm dữ liệu vận hành.

## Ảnh giao diện

Ảnh được chụp từ website chạy cục bộ. Trạng thái menu và chi nhánh phản ánh API chưa kết nối được database trong môi trường chụp.

![Hana Sushi English home page](docs/screenshots/01-home-en.png)

Màn hình tiếng Anh: [menu](docs/screenshots/02-menu-status-en.png) · [locations](docs/screenshots/03-locations-status-en.png) · [sign in](docs/screenshots/04-sign-in-en.png). Có thêm [trang chủ tiếng Việt](docs/screenshots/05-home-vi.png) và [giao diện điện thoại tiếng Nhật](docs/screenshots/06-home-mobile-ja.png).

![Trang chủ tiếng Nhật trên điện thoại](docs/screenshots/06-home-mobile-ja.png)
