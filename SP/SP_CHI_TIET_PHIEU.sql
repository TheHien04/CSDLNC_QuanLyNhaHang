USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm món vào chi tiết phiếu đặt
IF OBJECT_ID(N'dbo.SP_ThemChiTietPhieu', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemChiTietPhieu AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemChiTietPhieu
    @MA_PHIEU CHAR(10),
    @MA_MON CHAR(10),
    @SO_LUONG INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @SO_LUONG IS NULL OR @SO_LUONG <= 0
    BEGIN
        ;THROW 50061, N'Số lượng phải lớn hơn 0.', 1;
    END;

    INSERT INTO CHI_TIET_PHIEU (MA_PHIEU, MA_MON, SO_LUONG, DON_GIA_TAI_DAT)
    SELECT @MA_PHIEU, @MA_MON, @SO_LUONG, MA.GIA
    FROM dbo.MON_AN AS MA
    WHERE MA.MA_MON = @MA_MON;

    IF @@ROWCOUNT = 0
    BEGIN
        ;THROW 50064, N'Món ăn không tồn tại.', 1;
    END;
END;
GO

-- Cập nhật số lượng món trong phiếu
IF OBJECT_ID(N'dbo.SP_CapNhatChiTietPhieu', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatChiTietPhieu AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatChiTietPhieu
    @MA_PHIEU CHAR(10),
    @MA_MON CHAR(10),
    @SO_LUONG INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @SO_LUONG IS NULL OR @SO_LUONG <= 0
    BEGIN
        ;THROW 50062, N'Số lượng phải lớn hơn 0.', 1;
    END;

    UPDATE CHI_TIET_PHIEU
    SET SO_LUONG = @SO_LUONG
    WHERE MA_PHIEU = @MA_PHIEU AND MA_MON = @MA_MON;
    IF @@ROWCOUNT = 0
        THROW 50063, N'Chi tiết phiếu không tồn tại.', 1;
END;
GO

-- Xóa một món khỏi phiếu đặt
IF OBJECT_ID(N'dbo.SP_XoaChiTietPhieu', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XoaChiTietPhieu AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XoaChiTietPhieu
    @MA_PHIEU CHAR(10),
    @MA_MON CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM CHI_TIET_PHIEU
    WHERE MA_PHIEU = @MA_PHIEU AND MA_MON = @MA_MON;
END;
GO

-- Xem các món trong phiếu đặt
IF OBJECT_ID(N'dbo.SP_TimKiemChiTietPhieu', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimKiemChiTietPhieu AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimKiemChiTietPhieu
    @MA_PHIEU CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CTP.MA_PHIEU, CTP.MA_MON, MA.TEN_MON, CTP.SO_LUONG, CTP.DON_GIA_TAI_DAT AS GIA,
           CTP.SO_LUONG * CTP.DON_GIA_TAI_DAT AS THANH_TIEN
    FROM CHI_TIET_PHIEU CTP
    INNER JOIN MON_AN MA ON MA.MA_MON = CTP.MA_MON
    WHERE CTP.MA_PHIEU = @MA_PHIEU;
END;
GO
