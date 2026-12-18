USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm đơn hàng online
IF OBJECT_ID(N'dbo.SP_ThemDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemDonHangOnline
    @MA_DONHANG CHAR(10),
    @MA_KH CHAR(10),
    @NGAY_DAT DATE = NULL,
    @TRANGTHAI NVARCHAR(50) = N'Đang xử lý',
    @MA_TAIXE CHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO DON_HANG_ONLINE (MA_DONHANG, MA_KH, NGAY_DAT, TRANGTHAI, MA_TAIXE)
    VALUES (@MA_DONHANG, @MA_KH, COALESCE(@NGAY_DAT, CONVERT(date, GETDATE())), @TRANGTHAI, @MA_TAIXE);
END;
GO

-- Xóa đơn chưa có hóa đơn; khóa ngoại sẽ xóa chi tiết món đi kèm
IF OBJECT_ID(N'dbo.SP_XoaDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XoaDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XoaDonHangOnline
    @MA_DONHANG CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM HOA_DON WHERE MA_DONHANG = @MA_DONHANG)
        THROW 50051, N'Đơn hàng đã có hóa đơn nên không thể xóa.', 1;

    DELETE FROM DON_HANG_ONLINE WHERE MA_DONHANG = @MA_DONHANG;
END;
GO

-- Cập nhật trạng thái hoặc tài xế giao hàng
IF OBJECT_ID(N'dbo.SP_CapNhatDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatDonHangOnline
    @MA_DONHANG CHAR(10),
    @TRANGTHAI NVARCHAR(50) = NULL,
    @MA_TAIXE CHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE DON_HANG_ONLINE
    SET TRANGTHAI = COALESCE(@TRANGTHAI, TRANGTHAI),
        MA_TAIXE = COALESCE(@MA_TAIXE, MA_TAIXE)
    WHERE MA_DONHANG = @MA_DONHANG;

    IF @@ROWCOUNT = 0
        THROW 50053, N'Đơn hàng không tồn tại.', 1;
END;
GO

-- Tìm đơn hàng theo ngày đặt và khách hàng
IF OBJECT_ID(N'dbo.SP_TimDonHangOnlineTheoNgayVaKH', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimDonHangOnlineTheoNgayVaKH AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimDonHangOnlineTheoNgayVaKH
    @NGAY_DAT DATE,
    @MA_KH CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_DONHANG, MA_KH, NGAY_DAT, TRANGTHAI, MA_TAIXE
    FROM DON_HANG_ONLINE
    WHERE NGAY_DAT = @NGAY_DAT AND MA_KH = @MA_KH;
END;
GO

-- Tìm đơn hàng theo ngày đặt và tài xế
IF OBJECT_ID(N'dbo.SP_TimDonHangOnlineTheoNgayVaTaiXe', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimDonHangOnlineTheoNgayVaTaiXe AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimDonHangOnlineTheoNgayVaTaiXe
    @NGAY_DAT DATE,
    @MA_TAIXE CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_DONHANG, MA_KH, NGAY_DAT, TRANGTHAI, MA_TAIXE
    FROM DON_HANG_ONLINE
    WHERE NGAY_DAT = @NGAY_DAT AND MA_TAIXE = @MA_TAIXE;
END;
GO

-- Cập nhật ngày đặt
IF OBJECT_ID(N'dbo.SP_CapNhatNgayDatDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatNgayDatDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatNgayDatDonHangOnline
    @MA_DONHANG CHAR(10),
    @NGAY_DAT DATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE DON_HANG_ONLINE SET NGAY_DAT = @NGAY_DAT WHERE MA_DONHANG = @MA_DONHANG;
    IF @@ROWCOUNT = 0
        THROW 50054, N'Đơn hàng không tồn tại.', 1;
END;
GO

-- Liệt kê đơn hàng trong khoảng ngày
IF OBJECT_ID(N'dbo.SP_LietKeDonHangTheoKhoangNgay', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_LietKeDonHangTheoKhoangNgay AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_LietKeDonHangTheoKhoangNgay
    @NGAY_BATDAU DATE,
    @NGAY_KETTHUC DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF @NGAY_BATDAU > @NGAY_KETTHUC
        THROW 50055, N'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.', 1;

    SELECT MA_DONHANG, MA_KH, NGAY_DAT, TRANGTHAI, MA_TAIXE
    FROM DON_HANG_ONLINE
    WHERE NGAY_DAT >= @NGAY_BATDAU AND NGAY_DAT < DATEADD(day, 1, @NGAY_KETTHUC);
END;
GO

-- Thống kê số đơn theo khách hàng
IF OBJECT_ID(N'dbo.SP_ThongKeSoLuongDonHangTheoKH', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThongKeSoLuongDonHangTheoKH AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThongKeSoLuongDonHangTheoKH
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_KH, COUNT(*) AS SO_LUONG_DON
    FROM DON_HANG_ONLINE
    GROUP BY MA_KH;
END;
GO

-- Danh sách tài xế có đơn hàng trong ngày
IF OBJECT_ID(N'dbo.SP_LayDanhSachTaiXeTheoNgay', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_LayDanhSachTaiXeTheoNgay AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_LayDanhSachTaiXeTheoNgay
    @NGAY DATE
AS
BEGIN
    SET NOCOUNT ON;
    SELECT DISTINCT TX.MA_TAIXE, TX.HOTEN, TX.SDT, TX.BIEN_SO, TX.TRANGTHAI
    FROM DON_HANG_ONLINE DH
    INNER JOIN TAI_XE TX ON TX.MA_TAIXE = DH.MA_TAIXE
    WHERE DH.NGAY_DAT = @NGAY;
END;
GO

-- Liệt kê đơn chưa hoàn thành
IF OBJECT_ID(N'dbo.SP_LietKeDonHangChuaGiao', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_LietKeDonHangChuaGiao AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_LietKeDonHangChuaGiao
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_DONHANG, MA_KH, NGAY_DAT, TRANGTHAI, MA_TAIXE
    FROM DON_HANG_ONLINE
    WHERE TRANGTHAI IN (N'Đang xử lý', N'Đang giao');
END;
GO
