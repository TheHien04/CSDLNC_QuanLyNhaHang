USE QuanLyNhaHang;
GO
SET DATEFORMAT ymd
SET ARITHABORT, ANSI_PADDING, ANSI_WARNINGS, CONCAT_NULL_YIELDS_NULL, QUOTED_IDENTIFIER, ANSI_NULLS, NOCOUNT ON
SET NUMERIC_ROUNDABORT, IMPLICIT_TRANSACTIONS, XACT_ABORT OFF
GO

INSERT INTO MON_AN (MA_MON, TEN_MON, GIA, TRANGTHAI_PHUCVU)
VALUES
('MON001', N'Sushi cá hồi', 100000, '1'),
('MON002', N'Sushi tôm', 90000, '1'),
('MON003', N'Sushi cuộn', 80000, '1'),
('MON004', N'Tempura', 120000, '0'),
('MON005', N'Mì ramen', 70000, '1'),
('MON006', N'Cơm lươn Nhật (Unagi Don)', 150000, '1'),
('MON007', N'Takoyaki', 60000, '1'),
('MON008', N'Sashimi cá ngừ', 140000, '1'),
('MON009', N'Gyoza (bánh xếp Nhật)', 50000, '0'),
('MON010', N'Okonomiyaki (bánh xèo Nhật)', 110000, '0'),
('MON011', N'Tonkatsu (thịt heo chiên xù)', 130000, '1'),
('MON012', N'Yakiniku (thịt nướng Nhật)', 200000, '0'),
('MON013', N'Sukiyaki', 180000, '0'),
('MON014', N'Mì soba', 75000, '1'),
('MON015', N'Mì udon', 85000, '0'),
('MON016', N'Katsudon (cơm thịt heo chiên xù)', 125000, '1'),
('MON017', N'Chirashi Sushi (cơm sushi thập cẩm)', 160000, '0'),
('MON018', N'Mochi (bánh dẻo Nhật)', 45000, '0'),
('MON019', N'Dorayaki (bánh rán Nhật)', 55000, '0'),
('MON020', N'Taiyaki (bánh cá nhân đậu đỏ)', 65000, '1'),
('MON021', N'Karaage (gà rán Nhật)', 90000, '1'),
('MON022', N'Onigiri (cơm nắm Nhật)', 50000, '1'),
('MON023', N'Nabe (lẩu Nhật)', 220000, '0'),
('MON024', N'Yakitori (xiên gà nướng)', 105000, '1'),
('MON025', N'Chawanmushi (trứng hấp Nhật)', 140000, '1'),
('MON026', N'Matcha Parfait (kem trà xanh)', 95000, '1'),
('MON027', N'Ebi Fry (tôm chiên xù)', 70000, '1'),
('MON028', N'Hiyayakko (đậu hũ lạnh)', 50000, '1'),
('MON029', N'Agedashi Tofu (đậu hũ chiên giòn)', 60000, '0'),
('MON030', N'Anmitsu (món tráng miệng thạch trái cây)', 85000, '0');
