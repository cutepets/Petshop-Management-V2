-- =============================================================
-- Fix Vietnamese Diacritics in Database Records
-- Petshop_Management_V2
-- =============================================================
-- WARNING: Run on a BACKUP first! Review each UPDATE carefully.
-- These fix description/notes fields that were saved without diacritics.
-- =============================================================

-- 1. FinanceTransaction.description: "Thu tu don hang" -> "Thu từ đơn hàng"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thu tu don hang', 'Thu từ đơn hàng')
WHERE description LIKE '%Thu tu don hang%';

-- 2. FinanceTransaction.description: "Thu bo sung don hang" -> "Thu bổ sung đơn hàng"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thu bo sung don hang', 'Thu bổ sung đơn hàng')
WHERE description LIKE '%Thu bo sung don hang%';

-- 3. FinanceTransaction.description: "Ban hang don" -> "Bán hàng đơn"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Ban hang don', 'Bán hàng đơn')
WHERE description LIKE '%Ban hang don%';

-- 4. FinanceTransaction.description: "Thanh toan phieu nhap" -> "Thanh toán phiếu nhập"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thanh toan phieu nhap', 'Thanh toán phiếu nhập')
WHERE description LIKE '%Thanh toan phieu nhap%';

-- 5. FinanceTransaction.description: "Thanh toan NCC cho" -> "Thanh toán NCC cho"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thanh toan NCC cho', 'Thanh toán NCC cho')
WHERE description LIKE '%Thanh toan NCC cho%';

-- 6. FinanceTransaction.description: "Thanh toan mot phan" -> "Thanh toán một phần"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thanh toan mot phan', 'Thanh toán một phần')
WHERE description LIKE '%Thanh toan mot phan%';

-- 7. FinanceTransaction.description: "Thu tien don hang" -> "Thu tiền đơn hàng"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Thu tien don hang', 'Thu tiền đơn hàng')
WHERE description LIKE '%Thu tien don hang%';

-- 8. FinanceTransaction.description: "Chi cong no" -> "Chi công nợ"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Chi cong no', 'Chi công nợ')
WHERE description LIKE '%Chi cong no%';

-- 9. FinanceTransaction.description: "Coc tao dich vu" -> "Cọc tạo dịch vụ"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Coc tao dich vu', 'Cọc tạo dịch vụ')
WHERE description LIKE '%Coc tao dich vu%';

-- 10. FinanceTransaction.description: "Coc cap nhat don" -> "Cọc cập nhật đơn"
UPDATE "FinanceTransaction"
SET description = REPLACE(description, 'Coc cap nhat don', 'Cọc cập nhật đơn')
WHERE description LIKE '%Coc cap nhat don%';

-- 11. OrderTimeline notes: "Xuat kho" -> "Xuất kho"
UPDATE "OrderTimeline"
SET note = REPLACE(note, 'Xuat kho', 'Xuất kho')
WHERE note LIKE '%Xuat kho%';

-- 12. OrderTimeline notes: "san pham" -> "sản phẩm"
UPDATE "OrderTimeline"
SET note = REPLACE(note, 'san pham', 'sản phẩm')
WHERE note LIKE '%san pham%';

-- 13. InventoryLedger: quantityLabel fixes
UPDATE "InventoryLedger"
SET "quantityLabel" = REPLACE("quantityLabel", 'So luong', 'Số lượng')
WHERE "quantityLabel" LIKE '%So luong%';

UPDATE "InventoryLedger"
SET "quantityLabel" = REPLACE("quantityLabel", 'SKU kiem kho', 'SKU kiểm kho')
WHERE "quantityLabel" LIKE '%SKU kiem kho%';

-- 14. StockEntry reason: "Ban hang don" -> "Bán hàng đơn"  
UPDATE "StockEntry"
SET reason = REPLACE(reason, 'Ban hang don', 'Bán hàng đơn')
WHERE reason LIKE '%Ban hang don%';

-- 15. HotelStay notes cleanup
UPDATE "HotelStay"
SET notes = REPLACE(notes, 'Khach doi lich', 'Khách đổi lịch')
WHERE notes LIKE '%Khach doi lich%';

-- =============================================================
-- VERIFICATION: Run these SELECT queries first to preview changes
-- =============================================================
-- SELECT id, description FROM "FinanceTransaction" WHERE description ~ '[A-Z][a-z]+ (tu|tien|toan|bo sung|hang) (don|hang|phieu)';
-- SELECT id, note FROM "OrderTimeline" WHERE note LIKE '%Xuat kho%' OR note LIKE '%san pham%';
