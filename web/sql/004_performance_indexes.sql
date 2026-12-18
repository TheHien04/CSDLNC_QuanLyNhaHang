USE QuanLyNhaHang;
GO

/* Cover the measured customer/date, branch/date and review/date access paths. */
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.DON_HANG_ONLINE')
      AND name = N'IX_DONHANGONLINE_MAKH_NGAY'
)
    CREATE NONCLUSTERED INDEX IX_DONHANGONLINE_MAKH_NGAY
        ON dbo.DON_HANG_ONLINE (MA_KH, NGAY_DAT)
        INCLUDE (TRANGTHAI, MA_TAIXE);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.HOA_DON')
      AND name = N'IX_HOADON_CHINHANH_NGAY'
)
    CREATE NONCLUSTERED INDEX IX_HOADON_CHINHANH_NGAY
        ON dbo.HOA_DON (MA_CHINHANH, NGAY_LAP)
        INCLUDE (TONG_TIEN, GIAM_GIA);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.DANH_GIA')
      AND name = N'IX_DANHGIA_KH_NGAY'
)
    CREATE NONCLUSTERED INDEX IX_DANHGIA_KH_NGAY
        ON dbo.DANH_GIA (MA_KH, NGAY_DANHGIA)
        INCLUDE (DIEMPHUCVU, DIEMCHINHANH);
GO

PRINT N'Measured covering indexes are ready.';
GO
