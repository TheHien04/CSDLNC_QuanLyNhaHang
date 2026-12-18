USE QuanLyNhaHang;
GO

SET XACT_ABORT ON;
GO

IF OBJECT_ID(N'dbo.NHAN_VIEN', N'U') IS NULL
    THROW 51030, N'Không tìm thấy bảng dbo.NHAN_VIEN; hãy dựng schema lõi trước.', 1;
GO

IF EXISTS (
    SELECT 1
    FROM dbo.NHAN_VIEN AS E
    LEFT JOIN dbo.NHAN_VIEN AS M ON M.MA_NV = E.MA_QUANLI
    WHERE E.MA_QUANLI IS NOT NULL AND M.MA_NV IS NULL
)
    THROW 51031, N'Có mã quản lý không tồn tại. Hãy đối chiếu dữ liệu trước khi sửa khóa ngoại.', 1;
GO

/*
  Replace only a mismatched FK definition. DDL and validation are atomic so a
  failed replacement cannot leave the employee table without its FK.
*/
BEGIN TRY
    BEGIN TRANSACTION;

    IF EXISTS (
        SELECT 1
        FROM sys.foreign_keys AS FK
        WHERE FK.name = N'FK_NHANVIEN1'
          AND FK.parent_object_id = OBJECT_ID(N'dbo.NHAN_VIEN')
          AND (
              FK.referenced_object_id <> OBJECT_ID(N'dbo.NHAN_VIEN')
              OR FK.delete_referential_action <> 0
              OR (SELECT COUNT(*) FROM sys.foreign_key_columns AS FKC WHERE FKC.constraint_object_id = FK.object_id) <> 1
              OR NOT EXISTS (
                  SELECT 1
                  FROM sys.foreign_key_columns AS FKC
                  WHERE FKC.constraint_object_id = FK.object_id
                    AND FKC.parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.NHAN_VIEN'), N'MA_QUANLI', 'ColumnId')
                    AND FKC.referenced_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.NHAN_VIEN'), N'MA_NV', 'ColumnId')
              )
          )
    )
        ALTER TABLE dbo.NHAN_VIEN DROP CONSTRAINT FK_NHANVIEN1;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.foreign_keys
        WHERE name = N'FK_NHANVIEN1'
          AND parent_object_id = OBJECT_ID(N'dbo.NHAN_VIEN')
    )
        ALTER TABLE dbo.NHAN_VIEN WITH CHECK
            ADD CONSTRAINT FK_NHANVIEN1 FOREIGN KEY (MA_QUANLI)
            REFERENCES dbo.NHAN_VIEN (MA_NV);

    ALTER TABLE dbo.NHAN_VIEN WITH CHECK CHECK CONSTRAINT FK_NHANVIEN1;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

PRINT N'Employee manager foreign key uses safe NO ACTION delete behavior.';
GO
