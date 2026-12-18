USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH(N'dbo.DON_HANG_ONLINE', N'MA_CHINHANH') IS NULL
   OR COL_LENGTH(N'dbo.PHIEU_DAT', N'MA_CHINHANH') IS NULL
    THROW 51032, N'Chạy web/sql/001_application.sql trước khi cài kiểm tra chi nhánh.', 1;
GO

/* Refuse to install until already-known branch conflicts are reviewed. */
IF EXISTS (
    SELECT 1
    FROM dbo.HOA_DON I
    INNER JOIN dbo.DON_HANG_ONLINE O ON O.MA_DONHANG = I.MA_DONHANG
    WHERE (O.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
       OR (O.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> O.MA_CHINHANH))
    UNION ALL
    SELECT 1
    FROM dbo.HOA_DON I
    INNER JOIN dbo.PHIEU_DAT P ON P.MA_PHIEU = I.MA_PHIEU
    WHERE (P.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
       OR (P.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> P.MA_CHINHANH))
)
    THROW 51030, N'Đang có hóa đơn lệch chi nhánh với nguồn. Hãy đối chiếu dữ liệu trước khi cài trigger.', 1;
GO

IF OBJECT_ID(N'dbo.trg_HOA_DON_CheckBranchMatch', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_HOA_DON_CheckBranchMatch ON dbo.HOA_DON AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_HOA_DON_CheckBranchMatch
ON dbo.HOA_DON
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM inserted I
        INNER JOIN dbo.DON_HANG_ONLINE O ON O.MA_DONHANG = I.MA_DONHANG
        WHERE (O.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
           OR (O.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> O.MA_CHINHANH))
        UNION ALL
        SELECT 1
        FROM inserted I
        INNER JOIN dbo.PHIEU_DAT P ON P.MA_PHIEU = I.MA_PHIEU
        WHERE (P.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
           OR (P.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> P.MA_CHINHANH))
    )
        THROW 51031, N'Chi nhánh hóa đơn phải trùng với chi nhánh của nguồn đặt.', 1;
END;
GO

PRINT N'Invoice branch consistency trigger is ready.';
GO

IF OBJECT_ID(N'dbo.trg_DON_HANG_ONLINE_CheckInvoiceBranchMatch', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_DON_HANG_ONLINE_CheckInvoiceBranchMatch ON dbo.DON_HANG_ONLINE AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_DON_HANG_ONLINE_CheckInvoiceBranchMatch
ON dbo.DON_HANG_ONLINE
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM inserted O
        INNER JOIN dbo.HOA_DON I ON I.MA_DONHANG = O.MA_DONHANG
        WHERE (O.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
           OR (O.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> O.MA_CHINHANH))
    )
        THROW 51033, N'Không thể đổi chi nhánh đơn online vì hóa đơn hiện có thuộc chi nhánh khác.', 1;
END;
GO

IF OBJECT_ID(N'dbo.trg_PHIEU_DAT_CheckInvoiceBranchMatch', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_PHIEU_DAT_CheckInvoiceBranchMatch ON dbo.PHIEU_DAT AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_PHIEU_DAT_CheckInvoiceBranchMatch
ON dbo.PHIEU_DAT
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM inserted P
        INNER JOIN dbo.HOA_DON I ON I.MA_PHIEU = P.MA_PHIEU
        WHERE (P.MA_CHINHANH IS NULL AND I.MA_CHINHANH IS NOT NULL)
           OR (P.MA_CHINHANH IS NOT NULL AND (I.MA_CHINHANH IS NULL OR I.MA_CHINHANH <> P.MA_CHINHANH))
    )
        THROW 51034, N'Không thể đổi chi nhánh phiếu đặt vì hóa đơn hiện có thuộc chi nhánh khác.', 1;
END;
GO

PRINT N'Invoice and source branch changes are protected in both directions.';
GO
