USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
-- Thêm hóa đơn cho một đơn online hoặc một phiếu đặt
IF OBJECT_ID(N'dbo.THEM_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.THEM_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.THEM_HOADON
    @MA_HOADON CHAR(10),
    @MA_CHINHANH CHAR(10),
    @LOAI_HOADON NVARCHAR(20),
    @MA_DONHANG CHAR(10) = NULL,
    @MA_PHIEU CHAR(10) = NULL,
    @TONG_TIEN DECIMAL(19,2) = 0,
    @GIAM_GIA DECIMAL(19,2) = 0,
    @NGAY_LAP DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF ((@MA_DONHANG IS NULL AND @MA_PHIEU IS NULL)
        OR (@MA_DONHANG IS NOT NULL AND @MA_PHIEU IS NOT NULL))
        THROW 50071, N'Hóa đơn phải tham chiếu đúng một đơn online hoặc một phiếu đặt.', 1;
    IF @LOAI_HOADON IS NULL OR @LOAI_HOADON NOT IN (N'ONLINE', N'TRỰC TIẾP')
        THROW 50074, N'Loại hóa đơn không hợp lệ.', 1;
    IF @TONG_TIEN IS NULL OR @TONG_TIEN < 0 OR @GIAM_GIA IS NULL OR @GIAM_GIA < 0
        THROW 50072, N'Tổng tiền đầu vào và giảm giá không được để trống hoặc âm.', 1;
    IF (@LOAI_HOADON = N'ONLINE' AND @MA_DONHANG IS NULL)
       OR (@LOAI_HOADON = N'TRỰC TIẾP' AND @MA_PHIEU IS NULL)
        THROW 50073, N'Loại hóa đơn không khớp với nguồn đặt hàng.', 1;

    /* @TONG_TIEN remains in the signature for older callers. The stored total
       is derived from locked order lines so callers cannot create a mismatch. */
    DECLARE @StartedTransaction BIT = 0,
            @LineCount INT = 0,
            @DerivedTotal DECIMAL(19,2) = 0,
            @SourceBranch CHAR(10) = NULL;

    IF @@TRANCOUNT = 0
    BEGIN
        BEGIN TRANSACTION;
        SET @StartedTransaction = 1;
    END
    ELSE
        SAVE TRANSACTION AddInvoiceSave;

    BEGIN TRY
        IF @MA_DONHANG IS NOT NULL
        BEGIN
            SELECT @LineCount = COUNT(*),
                   @DerivedTotal = COALESCE(SUM(SO_LUONG * DON_GIA_TAI_DAT), 0)
            FROM dbo.CHI_TIET_DON_HANG_ONLINE WITH (UPDLOCK, HOLDLOCK)
            WHERE MA_DONHANG = @MA_DONHANG;

            IF EXISTS (SELECT 1 FROM dbo.CHI_TIET_DON_HANG_ONLINE WHERE MA_DONHANG = @MA_DONHANG AND DON_GIA_TAI_DAT IS NULL)
                THROW 50078, N'Không thể lập hóa đơn: đơn hàng còn dòng chưa chốt giá.', 1;

            IF COL_LENGTH(N'dbo.DON_HANG_ONLINE', N'MA_CHINHANH') IS NOT NULL
                EXEC sys.sp_executesql
                    N'SELECT @branch = MA_CHINHANH FROM dbo.DON_HANG_ONLINE WITH (UPDLOCK, HOLDLOCK) WHERE MA_DONHANG = @id;',
                    N'@id CHAR(10), @branch CHAR(10) OUTPUT', @id = @MA_DONHANG, @branch = @SourceBranch OUTPUT;
        END
        ELSE
        BEGIN
            SELECT @LineCount = COUNT(*),
                   @DerivedTotal = COALESCE(SUM(SO_LUONG * DON_GIA_TAI_DAT), 0)
            FROM dbo.CHI_TIET_PHIEU WITH (UPDLOCK, HOLDLOCK)
            WHERE MA_PHIEU = @MA_PHIEU;

            IF EXISTS (SELECT 1 FROM dbo.CHI_TIET_PHIEU WHERE MA_PHIEU = @MA_PHIEU AND DON_GIA_TAI_DAT IS NULL)
                THROW 50078, N'Không thể lập hóa đơn: phiếu đặt còn dòng chưa chốt giá.', 1;

            IF COL_LENGTH(N'dbo.PHIEU_DAT', N'MA_CHINHANH') IS NOT NULL
                EXEC sys.sp_executesql
                    N'SELECT @branch = MA_CHINHANH FROM dbo.PHIEU_DAT WITH (UPDLOCK, HOLDLOCK) WHERE MA_PHIEU = @id;',
                    N'@id CHAR(10), @branch CHAR(10) OUTPUT', @id = @MA_PHIEU, @branch = @SourceBranch OUTPUT;
        END;

        IF @LineCount = 0
            THROW 50079, N'Không thể lập hóa đơn cho nguồn chưa có dòng món.', 1;
        IF @GIAM_GIA > @DerivedTotal
            THROW 50072, N'Giảm giá không được lớn hơn tổng tiền các dòng món.', 1;
        IF @SourceBranch IS NOT NULL AND (@MA_CHINHANH IS NULL OR @SourceBranch <> @MA_CHINHANH)
            THROW 50080, N'Chi nhánh hóa đơn phải trùng với chi nhánh của đơn hàng hoặc phiếu đặt.', 1;

        INSERT INTO dbo.HOA_DON
            (MA_HOADON, MA_CHINHANH, MA_DONHANG, MA_PHIEU, TONG_TIEN, GIAM_GIA, NGAY_LAP, LOAI_HOADON)
        VALUES
            (@MA_HOADON, @MA_CHINHANH, @MA_DONHANG, @MA_PHIEU, @DerivedTotal, @GIAM_GIA,
             COALESCE(@NGAY_LAP, CONVERT(date, GETDATE())), @LOAI_HOADON);

        IF @StartedTransaction = 1 COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() = -1 AND @StartedTransaction = 1
            ROLLBACK TRANSACTION;
        ELSE IF XACT_STATE() = 1 AND @StartedTransaction = 1
            ROLLBACK TRANSACTION;
        ELSE IF XACT_STATE() = 1
            ROLLBACK TRANSACTION AddInvoiceSave;
        THROW;
    END CATCH;
END;
GO

-- Xóa hóa đơn
IF OBJECT_ID(N'dbo.XOA_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.XOA_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.XOA_HOADON
    @MA_HOADON CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM HOA_DON WHERE MA_HOADON = @MA_HOADON;
END;
GO

-- Cập nhật loại hóa đơn
IF OBJECT_ID(N'dbo.CAPNHAT_LOAI_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.CAPNHAT_LOAI_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.CAPNHAT_LOAI_HOADON
    @MA_HOADON CHAR(10),
    @LOAI_HOADON NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    IF @LOAI_HOADON IS NULL OR @LOAI_HOADON NOT IN (N'ONLINE', N'TRỰC TIẾP')
        THROW 50074, N'Loại hóa đơn không hợp lệ.', 1;

    UPDATE HOA_DON
    SET LOAI_HOADON = @LOAI_HOADON
    WHERE MA_HOADON = @MA_HOADON
      AND ((@LOAI_HOADON = N'ONLINE' AND MA_DONHANG IS NOT NULL AND MA_PHIEU IS NULL)
        OR (@LOAI_HOADON = N'TRỰC TIẾP' AND MA_DONHANG IS NULL AND MA_PHIEU IS NOT NULL));
    IF @@ROWCOUNT = 0
        THROW 50074, N'Hóa đơn không tồn tại hoặc loại hóa đơn không khớp nguồn đặt.', 1;
END;
GO

-- Tổng doanh thu theo chi nhánh
IF OBJECT_ID(N'dbo.TINH_DOANHTHU_CHINHANH', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.TINH_DOANHTHU_CHINHANH AS RETURN 0;');
GO
ALTER PROCEDURE dbo.TINH_DOANHTHU_CHINHANH
    @MA_CHINHANH CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT MA_CHINHANH, COALESCE(SUM(DOANH_THU), 0) AS TONG_DOANHTHU
    FROM DOANH_THU
    WHERE MA_CHINHANH = @MA_CHINHANH
    GROUP BY MA_CHINHANH;
END;
GO

-- Tính lại tổng tiền từ các chi tiết món thuộc hóa đơn
IF OBJECT_ID(N'dbo.TINH_TONGTIEN_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.TINH_TONGTIEN_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.TINH_TONGTIEN_HOADON
    @MA_HOADON CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @TONG_TIEN DECIMAL(19,2);
    SELECT @TONG_TIEN = COALESCE(SUM(D.SO_LUONG * D.GIA), 0)
    FROM HOA_DON HD
    OUTER APPLY (
        SELECT CTP.SO_LUONG, CTP.DON_GIA_TAI_DAT AS GIA
        FROM CHI_TIET_PHIEU CTP
        WHERE CTP.MA_PHIEU = HD.MA_PHIEU
        UNION ALL
        SELECT CTD.SO_LUONG, CTD.DON_GIA_TAI_DAT AS GIA
        FROM CHI_TIET_DON_HANG_ONLINE CTD
        WHERE CTD.MA_DONHANG = HD.MA_DONHANG
    ) D
    WHERE HD.MA_HOADON = @MA_HOADON;

    UPDATE HOA_DON SET TONG_TIEN = @TONG_TIEN WHERE MA_HOADON = @MA_HOADON;
    IF @@ROWCOUNT = 0
        THROW 50075, N'Hóa đơn không tồn tại.', 1;

    SELECT @TONG_TIEN AS TONG_TIEN;
END;
GO

-- Cập nhật giảm giá hóa đơn
IF OBJECT_ID(N'dbo.CAPNHAT_GIAMGIA_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.CAPNHAT_GIAMGIA_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.CAPNHAT_GIAMGIA_HOADON
    @MA_HOADON CHAR(10),
    @GIAM_GIA DECIMAL(19,2)
AS
BEGIN
    SET NOCOUNT ON;
    IF @GIAM_GIA < 0
        THROW 50076, N'Giảm giá không được âm.', 1;

    UPDATE HOA_DON
    SET GIAM_GIA = @GIAM_GIA
    WHERE MA_HOADON = @MA_HOADON AND @GIAM_GIA <= TONG_TIEN;
    IF @@ROWCOUNT = 0
        THROW 50077, N'Hóa đơn không tồn tại hoặc giảm giá lớn hơn tổng tiền.', 1;
END;
GO

-- Xem thông tin hóa đơn và các món được tính tiền
IF OBJECT_ID(N'dbo.LAY_THONGTIN_HOADON', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.LAY_THONGTIN_HOADON AS RETURN 0;');
GO
ALTER PROCEDURE dbo.LAY_THONGTIN_HOADON
    @MA_HOADON CHAR(10)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT MA_HOADON, MA_CHINHANH, MA_DONHANG, MA_PHIEU, TONG_TIEN, GIAM_GIA, NGAY_LAP, LOAI_HOADON
    FROM HOA_DON
    WHERE MA_HOADON = @MA_HOADON;

    SELECT D.MA_MON, D.TEN_MON, CTP.SO_LUONG, CTP.DON_GIA_TAI_DAT AS GIA,
           CTP.SO_LUONG * CTP.DON_GIA_TAI_DAT AS THANH_TIEN
    FROM HOA_DON HD
    INNER JOIN CHI_TIET_PHIEU CTP ON CTP.MA_PHIEU = HD.MA_PHIEU
    INNER JOIN MON_AN D ON D.MA_MON = CTP.MA_MON
    WHERE HD.MA_HOADON = @MA_HOADON
    UNION ALL
    SELECT D.MA_MON, D.TEN_MON, CTD.SO_LUONG, CTD.DON_GIA_TAI_DAT AS GIA,
           CTD.SO_LUONG * CTD.DON_GIA_TAI_DAT AS THANH_TIEN
    FROM HOA_DON HD
    INNER JOIN CHI_TIET_DON_HANG_ONLINE CTD ON CTD.MA_DONHANG = HD.MA_DONHANG
    INNER JOIN MON_AN D ON D.MA_MON = CTD.MA_MON
    WHERE HD.MA_HOADON = @MA_HOADON;
END;
GO
