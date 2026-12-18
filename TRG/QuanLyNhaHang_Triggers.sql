USE QuanLyNhaHang;
GO

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* A bounded sequence avoids probabilistic member-card collisions under load. */
DECLARE @nextCardNumber INT, @sequenceSql NVARCHAR(300);
IF OBJECT_ID(N'dbo.SeqMemberCard', N'SO') IS NULL
BEGIN
    SELECT @nextCardNumber = ISNULL(MAX(TRY_CONVERT(INT, SUBSTRING(RTRIM(MA_THE), 4, 7))), 0) + 1
    FROM dbo.THE_THANH_VIEN
    WHERE RTRIM(MA_THE) LIKE 'THE[0-9][0-9][0-9][0-9][0-9][0-9][0-9]';

    IF @nextCardNumber > 9999999
        THROW 50100, N'Đã hết dải mã thẻ THE#######.', 1;

    SET @sequenceSql = N'CREATE SEQUENCE dbo.SeqMemberCard AS INT START WITH '
        + CONVERT(NVARCHAR(20), @nextCardNumber)
        + N' INCREMENT BY 1 MINVALUE 1 MAXVALUE 9999999 NO CYCLE CACHE 50;';
    EXEC sys.sp_executesql @sequenceSql;
END;
IF EXISTS (SELECT 1 FROM sys.sequences WHERE object_id = OBJECT_ID(N'dbo.SeqMemberCard') AND TRY_CONVERT(BIGINT, current_value) > 9999999)
    THROW 50103, N'Sequence mã thẻ đã vượt định dạng THE#######; cần đối chiếu trước khi tạo thẻ mới.', 1;
IF EXISTS (SELECT 1 FROM sys.sequences WHERE object_id = OBJECT_ID(N'dbo.SeqMemberCard') AND (TRY_CONVERT(BIGINT, maximum_value) IS NULL OR TRY_CONVERT(BIGINT, maximum_value) <> 9999999 OR is_cycling = 1))
    EXEC sys.sp_executesql N'ALTER SEQUENCE dbo.SeqMemberCard MAXVALUE 9999999 NO CYCLE CACHE 50;';
GO

IF OBJECT_ID(N'dbo.trg_KHACH_HANG_UppercaseName', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_KHACH_HANG_UppercaseName ON dbo.KHACH_HANG AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_KHACH_HANG_UppercaseName
ON dbo.KHACH_HANG
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE KH
    SET HOTEN = UPPER(I.HOTEN)
    FROM dbo.KHACH_HANG KH
    INNER JOIN inserted I ON I.MA_KH = KH.MA_KH
    WHERE KH.HOTEN <> UPPER(I.HOTEN);
END;
GO
IF OBJECT_ID(N'dbo.trg_KHACH_HANG_AddMemberCard', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_KHACH_HANG_AddMemberCard ON dbo.KHACH_HANG AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_KHACH_HANG_AddMemberCard
ON dbo.KHACH_HANG
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @TODAY DATE = CONVERT(date, GETDATE());

    INSERT INTO dbo.THE_THANH_VIEN
        (MA_THE, MA_KH, NGAYLAP, MA_NV, LOAITHE, DIEM_TICHLUY, HOAT_DONG_THE, NGAY_CAPNHAT)
    SELECT 'THE' + RIGHT('0000000' + CONVERT(VARCHAR(7), NEXT VALUE FOR dbo.SeqMemberCard), 7),
           I.MA_KH, @TODAY, NULL, N'Membership', 0, 1, @TODAY
    FROM inserted I
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.THE_THANH_VIEN TV WHERE TV.MA_KH = I.MA_KH
    );
END;
GO
IF OBJECT_ID(N'dbo.trg_DANH_GIA_CheckDiem', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_DANH_GIA_CheckDiem ON dbo.DANH_GIA AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_DANH_GIA_CheckDiem
ON dbo.DANH_GIA
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted
        WHERE (DIEMPHUCVU IS NOT NULL AND (DIEMPHUCVU < 1 OR DIEMPHUCVU > 5))
           OR (DIEMCHINHANH IS NOT NULL AND (DIEMCHINHANH < 1 OR DIEMCHINHANH > 5))
           OR (DIEMCHATLUONGMON IS NOT NULL AND (DIEMCHATLUONGMON < 1 OR DIEMCHATLUONGMON > 5))
           OR (DIEMGIACA IS NOT NULL AND (DIEMGIACA < 1 OR DIEMGIACA > 5))
           OR (DIEMTAIXE IS NOT NULL AND (DIEMTAIXE < 1 OR DIEMTAIXE > 5))
    )
        THROW 50101, N'Điểm đánh giá phải nằm trong khoảng từ 1 đến 5.', 1;
END;
GO
IF OBJECT_ID(N'dbo.trg_DANH_GIA_DefaultNgay', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_DANH_GIA_DefaultNgay ON dbo.DANH_GIA AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_DANH_GIA_DefaultNgay
ON dbo.DANH_GIA
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE DG
    SET NGAY_DANHGIA = CONVERT(date, GETDATE())
    FROM dbo.DANH_GIA DG
    INNER JOIN inserted I
        ON I.MA_DANHGIA = DG.MA_DANHGIA AND I.MA_KH = DG.MA_KH
    WHERE I.NGAY_DANHGIA IS NULL;
END;
GO
IF OBJECT_ID(N'dbo.trg_DON_HANG_ONLINE_CheckTrangThai', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_DON_HANG_ONLINE_CheckTrangThai ON dbo.DON_HANG_ONLINE AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_DON_HANG_ONLINE_CheckTrangThai
ON dbo.DON_HANG_ONLINE
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM inserted
        WHERE TRANGTHAI IS NULL
           OR TRANGTHAI NOT IN (N'Đang xử lý', N'Đang giao', N'Đã giao', N'Đã hủy')
    )
        THROW 50102, N'Trạng thái đơn hàng không hợp lệ.', 1;
END;
GO
IF OBJECT_ID(N'dbo.trg_DON_HANG_ONLINE_UpdateTaiXe', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_DON_HANG_ONLINE_UpdateTaiXe ON dbo.DON_HANG_ONLINE AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_DON_HANG_ONLINE_UpdateTaiXe
ON dbo.DON_HANG_ONLINE
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH TaiXeAnhHuong AS (
        SELECT MA_TAIXE FROM inserted WHERE MA_TAIXE IS NOT NULL
        UNION
        SELECT MA_TAIXE FROM deleted WHERE MA_TAIXE IS NOT NULL
    )
    UPDATE TX
    SET TRANGTHAI = CASE WHEN EXISTS (
            SELECT 1
            FROM dbo.DON_HANG_ONLINE DH
            WHERE DH.MA_TAIXE = TX.MA_TAIXE
              AND DH.TRANGTHAI IN (N'Đang xử lý', N'Đang giao')
        ) THEN N'Đang giao' ELSE N'Rảnh' END
    FROM dbo.TAI_XE TX
    INNER JOIN TaiXeAnhHuong A ON A.MA_TAIXE = TX.MA_TAIXE
    WHERE TX.TRANGTHAI <> CASE WHEN EXISTS (
            SELECT 1
            FROM dbo.DON_HANG_ONLINE DH
            WHERE DH.MA_TAIXE = TX.MA_TAIXE
              AND DH.TRANGTHAI IN (N'Đang xử lý', N'Đang giao')
        ) THEN N'Đang giao' ELSE N'Rảnh' END;
END;
GO

-- Khởi tạo trạng thái tài xế theo các đơn đã được nạp trước khi cài trigger.
UPDATE TX
SET TRANGTHAI = CASE WHEN EXISTS (
        SELECT 1
        FROM dbo.DON_HANG_ONLINE DH
        WHERE DH.MA_TAIXE = TX.MA_TAIXE
          AND DH.TRANGTHAI IN (N'Đang xử lý', N'Đang giao')
    ) THEN N'Đang giao' ELSE N'Rảnh' END
FROM dbo.TAI_XE TX;
GO
IF OBJECT_ID(N'dbo.trg_CHI_TIET_PHIEU_UpdateHoaDonTotal', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_CHI_TIET_PHIEU_UpdateHoaDonTotal ON dbo.CHI_TIET_PHIEU AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_CHI_TIET_PHIEU_UpdateHoaDonTotal
ON dbo.CHI_TIET_PHIEU
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
       AND EXISTS (
           SELECT 1 FROM deleted D
           WHERE NOT EXISTS (
               SELECT 1 FROM inserted I WHERE I.MA_PHIEU = D.MA_PHIEU AND I.MA_MON = D.MA_MON
           )
       )
        THROW 50104, N'Không được đổi khóa của dòng chi tiết phiếu; hãy xóa và tạo lại trước khi lập hóa đơn.', 1;

    IF EXISTS (
        SELECT 1
        FROM inserted I
        INNER JOIN deleted D ON D.MA_PHIEU = I.MA_PHIEU AND D.MA_MON = I.MA_MON
        WHERE D.DON_GIA_TAI_DAT IS NOT NULL
          AND I.DON_GIA_TAI_DAT IS NOT NULL
          AND D.DON_GIA_TAI_DAT <> I.DON_GIA_TAI_DAT
    )
        THROW 50105, N'Giá tại thời điểm đặt của dòng phiếu là bất biến.', 1;

    ;WITH PhieuAnhHuong AS (
        SELECT MA_PHIEU FROM inserted
        UNION
        SELECT MA_PHIEU FROM deleted
    ), TongTheoHoaDon AS (
        SELECT HD.MA_HOADON, COALESCE(SUM(CTP.SO_LUONG * COALESCE(CTP.DON_GIA_TAI_DAT, MA.GIA)), 0) AS TONG_TIEN
        FROM dbo.HOA_DON HD
        INNER JOIN PhieuAnhHuong A ON A.MA_PHIEU = HD.MA_PHIEU
        LEFT JOIN dbo.CHI_TIET_PHIEU CTP ON CTP.MA_PHIEU = HD.MA_PHIEU
        LEFT JOIN dbo.MON_AN MA ON MA.MA_MON = CTP.MA_MON
        GROUP BY HD.MA_HOADON
    )
    UPDATE HD
    SET TONG_TIEN = T.TONG_TIEN
    FROM dbo.HOA_DON HD
    INNER JOIN TongTheoHoaDon T ON T.MA_HOADON = HD.MA_HOADON
    WHERE COALESCE(HD.TONG_TIEN, 0) <> T.TONG_TIEN;
END;
GO
IF OBJECT_ID(N'dbo.trg_CHI_TIET_DON_HANG_ONLINE_UpdateHoaDonTotal', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_CHI_TIET_DON_HANG_ONLINE_UpdateHoaDonTotal ON dbo.CHI_TIET_DON_HANG_ONLINE AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_CHI_TIET_DON_HANG_ONLINE_UpdateHoaDonTotal
ON dbo.CHI_TIET_DON_HANG_ONLINE
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
       AND EXISTS (
           SELECT 1 FROM deleted D
           WHERE NOT EXISTS (
               SELECT 1 FROM inserted I WHERE I.MA_DONHANG = D.MA_DONHANG AND I.MA_MON = D.MA_MON
           )
       )
        THROW 50106, N'Không được đổi khóa của dòng chi tiết đơn online; hãy xóa và tạo lại trước khi lập hóa đơn.', 1;

    IF EXISTS (
        SELECT 1
        FROM inserted I
        INNER JOIN deleted D ON D.MA_DONHANG = I.MA_DONHANG AND D.MA_MON = I.MA_MON
        WHERE D.DON_GIA_TAI_DAT IS NOT NULL
          AND I.DON_GIA_TAI_DAT IS NOT NULL
          AND D.DON_GIA_TAI_DAT <> I.DON_GIA_TAI_DAT
    )
        THROW 50107, N'Giá tại thời điểm đặt của dòng đơn online là bất biến.', 1;

    ;WITH DonHangAnhHuong AS (
        SELECT MA_DONHANG FROM inserted
        UNION
        SELECT MA_DONHANG FROM deleted
    ), TongTheoHoaDon AS (
        SELECT HD.MA_HOADON, COALESCE(SUM(CTD.SO_LUONG * COALESCE(CTD.DON_GIA_TAI_DAT, MA.GIA)), 0) AS TONG_TIEN
        FROM dbo.HOA_DON HD
        INNER JOIN DonHangAnhHuong A ON A.MA_DONHANG = HD.MA_DONHANG
        LEFT JOIN dbo.CHI_TIET_DON_HANG_ONLINE CTD ON CTD.MA_DONHANG = HD.MA_DONHANG
        LEFT JOIN dbo.MON_AN MA ON MA.MA_MON = CTD.MA_MON
        GROUP BY HD.MA_HOADON
    )
    UPDATE HD
    SET TONG_TIEN = T.TONG_TIEN
    FROM dbo.HOA_DON HD
    INNER JOIN TongTheoHoaDon T ON T.MA_HOADON = HD.MA_HOADON
    WHERE COALESCE(HD.TONG_TIEN, 0) <> T.TONG_TIEN;
END;
GO
IF OBJECT_ID(N'dbo.trg_THE_THANH_VIEN_UpdateNgayCapNhat', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_THE_THANH_VIEN_UpdateNgayCapNhat ON dbo.THE_THANH_VIEN AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_THE_THANH_VIEN_UpdateNgayCapNhat
ON dbo.THE_THANH_VIEN
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE TV
    SET NGAY_CAPNHAT = CONVERT(date, GETDATE())
    FROM dbo.THE_THANH_VIEN TV
    INNER JOIN inserted I ON I.MA_THE = TV.MA_THE
    INNER JOIN deleted D ON D.MA_THE = TV.MA_THE
    WHERE ISNULL(I.DIEM_TICHLUY, -1) <> ISNULL(D.DIEM_TICHLUY, -1);
END;
GO
IF OBJECT_ID(N'dbo.trg_HOA_DON_UpdateDiemTichLuy', N'TR') IS NULL
    EXEC(N'CREATE TRIGGER dbo.trg_HOA_DON_UpdateDiemTichLuy ON dbo.HOA_DON AFTER INSERT AS RETURN;');
GO
ALTER TRIGGER dbo.trg_HOA_DON_UpdateDiemTichLuy
ON dbo.HOA_DON
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH HoaDonDelta AS (
        SELECT MA_DONHANG, MA_PHIEU, TONG_TIEN, GIAM_GIA, 1 AS HE_SO
        FROM inserted
        UNION ALL
        SELECT MA_DONHANG, MA_PHIEU, TONG_TIEN, GIAM_GIA, -1 AS HE_SO
        FROM deleted
    ), DiemTheoKhach AS (
        SELECT COALESCE(DH.MA_KH, PD.MA_KH) AS MA_KH,
               SUM(
                   CASE
                       WHEN COALESCE(X.TONG_TIEN, 0) > COALESCE(X.GIAM_GIA, 0)
                       THEN CONVERT(int, FLOOR((X.TONG_TIEN - COALESCE(X.GIAM_GIA, 0)) / 100000.0)) * X.HE_SO
                       ELSE 0
                   END
               ) AS DIEM_THAYDOI
        FROM HoaDonDelta X
        LEFT JOIN dbo.DON_HANG_ONLINE DH ON DH.MA_DONHANG = X.MA_DONHANG
        LEFT JOIN dbo.PHIEU_DAT PD ON PD.MA_PHIEU = X.MA_PHIEU
        GROUP BY COALESCE(DH.MA_KH, PD.MA_KH)
    )
    UPDATE TV
    SET DIEM_TICHLUY = CASE
            WHEN COALESCE(TV.DIEM_TICHLUY, 0) + D.DIEM_THAYDOI < 0 THEN 0
            ELSE COALESCE(TV.DIEM_TICHLUY, 0) + D.DIEM_THAYDOI
        END,
        NGAY_CAPNHAT = CONVERT(date, GETDATE())
    FROM dbo.THE_THANH_VIEN TV
    INNER JOIN DiemTheoKhach D ON D.MA_KH = TV.MA_KH
    WHERE D.MA_KH IS NOT NULL AND D.DIEM_THAYDOI <> 0;
END;
GO
