USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Xem một món hoặc toàn bộ danh sách món ăn
IF OBJECT_ID(N'dbo.SP_XemDanhSachMonAn', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XemDanhSachMonAn AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XemDanhSachMonAn
    @MA_MON CHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT MA_MON, TEN_MON, GIA, TRANGTHAI_PHUCVU
    FROM MON_AN
    WHERE @MA_MON IS NULL OR MA_MON = @MA_MON;
END;
GO

-- Cập nhật món ăn; trạng thái phục vụ là BIT (1: phục vụ, 0: ngừng phục vụ)
IF OBJECT_ID(N'dbo.SP_CapNhatMonAn', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatMonAn AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatMonAn
    @MA_MON CHAR(10),
    @TEN_MON NVARCHAR(100) = NULL,
    @GIA DECIMAL(19,2) = NULL,
    @TRANGTHAI_PHUCVU BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @GIA IS NOT NULL AND @GIA <= 0
        THROW 50011, N'Giá món ăn phải lớn hơn 0.', 1;

    UPDATE MON_AN
    SET TEN_MON = COALESCE(@TEN_MON, TEN_MON),
        GIA = COALESCE(@GIA, GIA),
        TRANGTHAI_PHUCVU = COALESCE(@TRANGTHAI_PHUCVU, TRANGTHAI_PHUCVU)
    WHERE MA_MON = @MA_MON;

    IF @@ROWCOUNT = 0
        THROW 50012, N'Món ăn không tồn tại.', 1;
END;
GO

-- Thêm món ăn
IF OBJECT_ID(N'dbo.SP_ThemMonAn', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemMonAn AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemMonAn
    @MA_MON CHAR(10),
    @TEN_MON NVARCHAR(100),
    @GIA DECIMAL(19,2),
    @TRANGTHAI_PHUCVU BIT
AS
BEGIN
    SET NOCOUNT ON;

    IF @GIA <= 0
        THROW 50013, N'Giá món ăn phải lớn hơn 0.', 1;

    INSERT INTO MON_AN (MA_MON, TEN_MON, GIA, TRANGTHAI_PHUCVU)
    VALUES (@MA_MON, @TEN_MON, @GIA, @TRANGTHAI_PHUCVU);
END;
GO

-- Tìm món ăn theo tên
IF OBJECT_ID(N'dbo.SP_TimMonAnTheoTen', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimMonAnTheoTen AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimMonAnTheoTen
    @TEN_MON NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT MA_MON, TEN_MON, GIA, TRANGTHAI_PHUCVU
    FROM MON_AN
    WHERE TEN_MON LIKE N'%' + @TEN_MON + N'%';
END;
GO
