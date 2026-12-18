USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
--xem danh sách nhân viên của một bộ phận
IF OBJECT_ID(N'dbo.SP_XemDanhSachNhanVienBoPhan', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XemDanhSachNhanVienBoPhan AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XemDanhSachNhanVienBoPhan
    @MA_BOPHAN CHAR(10) -- Mã bộ phận cần tìm
AS
BEGIN
	SET NOCOUNT ON;
    -- Kiểm tra xem bộ phận có tồn tại không
	IF NOT EXISTS (SELECT 1 FROM BO_PHAN WHERE MA_BOPHAN = @MA_BOPHAN)
    BEGIN
        PRINT 'Bộ phận không tồn tại';
        RETURN;
    END

    -- Truy vấn danh sách nhân viên thuộc bộ phận
    SELECT *
    FROM NHAN_VIEN
    WHERE MA_BOPHAN = @MA_BOPHAN
	ORDER BY MA_CHINHANH DESC
END;
GO
