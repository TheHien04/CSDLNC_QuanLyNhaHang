USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm phiếu đặt theo các cột có trong PHIEU_DAT
IF OBJECT_ID(N'dbo.SP_ThemPhieuDat', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemPhieuDat AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemPhieuDat
    @MA_PHIEU CHAR(10),
    @MA_KH CHAR(10),
    @MA_NV CHAR(10) = NULL,
    @NGAY_DAT DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO PHIEU_DAT (MA_PHIEU, MA_KH, MA_NV, NGAY_DAT)
    VALUES (@MA_PHIEU, @MA_KH, @MA_NV, COALESCE(@NGAY_DAT, CONVERT(date, GETDATE())));
END;
GO

-- Xóa phiếu đặt chưa có hóa đơn; khóa ngoại sẽ xóa chi tiết món đi kèm
IF OBJECT_ID(N'dbo.SP_XoaPhieuDat', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XoaPhieuDat AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XoaPhieuDat
    @MA_PHIEU CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM HOA_DON WHERE MA_PHIEU = @MA_PHIEU)
        THROW 50021, N'Phiếu đặt đã có hóa đơn nên không thể xóa.', 1;

    DELETE FROM PHIEU_DAT WHERE MA_PHIEU = @MA_PHIEU;
END;
GO

-- Tìm phiếu đặt theo ngày, khách hàng hoặc nhân viên lập
IF OBJECT_ID(N'dbo.SP_TimKiemPhieuDat', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimKiemPhieuDat AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimKiemPhieuDat
    @NGAY_DAT DATE = NULL,
    @MA_KH CHAR(10) = NULL,
    @MA_NV CHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT MA_PHIEU, MA_KH, MA_NV, NGAY_DAT
    FROM PHIEU_DAT
    WHERE (@NGAY_DAT IS NULL OR NGAY_DAT = @NGAY_DAT)
      AND (@MA_KH IS NULL OR MA_KH = @MA_KH)
      AND (@MA_NV IS NULL OR MA_NV = @MA_NV);
END;
GO

-- Cập nhật thông tin phiếu đặt
IF OBJECT_ID(N'dbo.SP_CapNhatPhieuDat', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatPhieuDat AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatPhieuDat
    @MA_PHIEU CHAR(10),
    @MA_KH CHAR(10) = NULL,
    @MA_NV CHAR(10) = NULL,
    @NGAY_DAT DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE PHIEU_DAT
    SET MA_KH = COALESCE(@MA_KH, MA_KH),
        MA_NV = COALESCE(@MA_NV, MA_NV),
        NGAY_DAT = COALESCE(@NGAY_DAT, NGAY_DAT)
    WHERE MA_PHIEU = @MA_PHIEU;

    IF @@ROWCOUNT = 0
        THROW 50023, N'Phiếu đặt không tồn tại.', 1;
END;
GO
