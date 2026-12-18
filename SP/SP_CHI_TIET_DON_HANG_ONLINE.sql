USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm chi tiết đơn hàng online
IF OBJECT_ID(N'dbo.SP_ThemChiTietDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_ThemChiTietDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_ThemChiTietDonHangOnline
    @MA_DONHANG CHAR(10),
    @MA_MON CHAR(10),
    @SO_LUONG INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @SO_LUONG IS NULL OR @SO_LUONG <= 0
    BEGIN
        ;THROW 50092, N'Số lượng phải lớn hơn 0.', 1;
    END;

    INSERT INTO CHI_TIET_DON_HANG_ONLINE (MA_DONHANG, MA_MON, SO_LUONG, DON_GIA_TAI_DAT)
    SELECT @MA_DONHANG, @MA_MON, @SO_LUONG, MA.GIA
    FROM dbo.MON_AN AS MA
    WHERE MA.MA_MON = @MA_MON;

    IF @@ROWCOUNT = 0
    BEGIN
        ;THROW 50093, N'Món ăn không tồn tại.', 1;
    END;
END;
GO

-- Xóa chi tiết đơn hàng online
IF OBJECT_ID(N'dbo.SP_XoaChiTietDonHangOnline', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_XoaChiTietDonHangOnline AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_XoaChiTietDonHangOnline
    @MA_DONHANG CHAR(10),
    @MA_MON CHAR(10)
AS
BEGIN
    DELETE FROM CHI_TIET_DON_HANG_ONLINE
    WHERE MA_DONHANG = @MA_DONHANG AND MA_MON = @MA_MON;
END;
GO

-- Tìm kiếm chi tiết đơn hàng dựa trên MA_DONHANG
IF OBJECT_ID(N'dbo.SP_TimKiemChiTietDonHang', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_TimKiemChiTietDonHang AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_TimKiemChiTietDonHang
    @MA_DONHANG CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_DONHANG, MA_MON, SO_LUONG, DON_GIA_TAI_DAT,
           SO_LUONG * DON_GIA_TAI_DAT AS THANH_TIEN
    FROM CHI_TIET_DON_HANG_ONLINE
    WHERE MA_DONHANG = @MA_DONHANG;
END;
GO

-- Cập nhật số lượng cho từ chi tiết đơn hàng
IF OBJECT_ID(N'dbo.SP_CapNhatSoLuongChiTietDonHang', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_CapNhatSoLuongChiTietDonHang AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_CapNhatSoLuongChiTietDonHang
    @MA_DONHANG CHAR(10),
    @MA_MON CHAR(10),
    @SO_LUONG INT
AS
BEGIN
    SET NOCOUNT ON;
    IF @SO_LUONG IS NULL OR @SO_LUONG <= 0
    BEGIN
        ;THROW 50094, N'Số lượng phải lớn hơn 0.', 1;
    END;

    UPDATE CHI_TIET_DON_HANG_ONLINE
    SET SO_LUONG = @SO_LUONG
    WHERE MA_DONHANG = @MA_DONHANG AND MA_MON = @MA_MON;

    IF @@ROWCOUNT = 0
    BEGIN
        ;THROW 50095, N'Chi tiết đơn hàng không tồn tại.', 1;
    END;
END;
GO

-- Xếp hạng món bán chạy trong cả đơn online và phiếu đặt
IF OBJECT_ID(N'dbo.SP_DanhSachMonMuaNhieuNhat', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.SP_DanhSachMonMuaNhieuNhat AS RETURN 0;');
GO
ALTER PROCEDURE dbo.SP_DanhSachMonMuaNhieuNhat
    @SO_LUONG INT = 10
AS
BEGIN
    SET NOCOUNT ON;
    IF @SO_LUONG <= 0
        THROW 50091, N'Số lượng kết quả phải lớn hơn 0.', 1;

    ;WITH TatCaChiTiet AS (
        SELECT MA_MON, SO_LUONG FROM CHI_TIET_DON_HANG_ONLINE
        UNION ALL
        SELECT MA_MON, SO_LUONG FROM CHI_TIET_PHIEU
    )
    SELECT TOP (@SO_LUONG) MA.MA_MON, MA.TEN_MON, SUM(CT.SO_LUONG) AS TONG_SO_LUONG
    FROM TatCaChiTiet CT
    INNER JOIN MON_AN MA ON MA.MA_MON = CT.MA_MON
    GROUP BY MA.MA_MON, MA.TEN_MON
    ORDER BY SUM(CT.SO_LUONG) DESC, MA.TEN_MON;
END;
GO
