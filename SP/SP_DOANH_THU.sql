USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm doanh thu của một chi nhánh trong một ngày
IF OBJECT_ID(N'dbo.SP_ThemDoanhThu', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemDoanhThu AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemDoanhThu
    @MA_DOANHTHU CHAR(10),
    @MA_CHINHANH CHAR(10),
    @DOANH_THU DECIMAL(19,2),
    @NGAY DATE
AS
BEGIN
    SET NOCOUNT ON;

    IF @DOANH_THU < 0
        THROW 50041, N'Doanh thu không được âm.', 1;

    INSERT INTO DOANH_THU (MA_DOANHTHU, MA_CHINHANH, DOANH_THU, NGAY)
    VALUES (@MA_DOANHTHU, @MA_CHINHANH, @DOANH_THU, @NGAY);
END;
GO

-- Tìm doanh thu theo chi nhánh và ngày
IF OBJECT_ID(N'dbo.SP_TimDoanhThuTheoChiNhanhVaNgay', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimDoanhThuTheoChiNhanhVaNgay AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimDoanhThuTheoChiNhanhVaNgay
    @MA_CHINHANH CHAR(10),
    @NGAY DATE
AS
BEGIN
    SET NOCOUNT ON;

    SELECT MA_DOANHTHU, MA_CHINHANH, DOANH_THU, NGAY
    FROM DOANH_THU
    WHERE MA_CHINHANH = @MA_CHINHANH AND NGAY = @NGAY;
END;
GO

-- Tổng doanh thu theo tháng; dùng khoảng ngày để index NGAY có thể được sử dụng
IF OBJECT_ID(N'dbo.SP_TinhDoanhThuTheoThang', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TinhDoanhThuTheoThang AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TinhDoanhThuTheoThang
    @MA_CHINHANH CHAR(10),
    @THANG INT,
    @NAM INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @THANG NOT BETWEEN 1 AND 12
        THROW 50042, N'Tháng phải nằm trong khoảng 1 đến 12.', 1;

    DECLARE @TU_NGAY DATE = DATEFROMPARTS(@NAM, @THANG, 1);
    SELECT COALESCE(SUM(DOANH_THU), 0) AS TONG_DOANHTHU
    FROM DOANH_THU
    WHERE MA_CHINHANH = @MA_CHINHANH
      AND NGAY >= @TU_NGAY AND NGAY < DATEADD(month, 1, @TU_NGAY);
END;
GO

-- Tổng doanh thu theo quý
IF OBJECT_ID(N'dbo.SP_TinhDoanhThuTheoQui', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TinhDoanhThuTheoQui AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TinhDoanhThuTheoQui
    @MA_CHINHANH CHAR(10),
    @QUY INT,
    @NAM INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @QUY NOT BETWEEN 1 AND 4
        THROW 50043, N'Quý phải nằm trong khoảng 1 đến 4.', 1;

    DECLARE @THANG_BD INT = ((@QUY - 1) * 3) + 1;
    DECLARE @TU_NGAY DATE = DATEFROMPARTS(@NAM, @THANG_BD, 1);
    SELECT COALESCE(SUM(DOANH_THU), 0) AS TONG_DOANHTHU
    FROM DOANH_THU
    WHERE MA_CHINHANH = @MA_CHINHANH
      AND NGAY >= @TU_NGAY AND NGAY < DATEADD(month, 3, @TU_NGAY);
END;
GO

-- Tổng doanh thu theo năm
IF OBJECT_ID(N'dbo.SP_TinhDoanhThuTheoNam', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TinhDoanhThuTheoNam AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TinhDoanhThuTheoNam
    @MA_CHINHANH CHAR(10),
    @NAM INT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @TU_NGAY DATE = DATEFROMPARTS(@NAM, 1, 1);

    SELECT COALESCE(SUM(DOANH_THU), 0) AS TONG_DOANHTHU
    FROM DOANH_THU
    WHERE MA_CHINHANH = @MA_CHINHANH
      AND NGAY >= @TU_NGAY AND NGAY < DATEADD(year, 1, @TU_NGAY);
END;
GO
