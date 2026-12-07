import {
  formatExchangeCreditPaymentNote,
  formatExchangeOrderNote,
  formatExchangePaymentAccountLabel,
  formatExchangeStockExportReason,
} from './order-return.application';

describe('order-return.application', () => {
  it('formats exchange order notes with Vietnamese accents', () => {
    expect(formatExchangeOrderNote('DH260507002', 50_000)).toBe(
      'Đơn đổi hàng từ #DH260507002. Credit được áp dụng: 50.000đ',
    );
    expect(formatExchangeCreditPaymentNote('DH260507002', 50_000)).toBe(
      'Đơn đổi hàng từ #DH260507002. Credit 50.000đ đã được áp dụng.',
    );
    expect(formatExchangePaymentAccountLabel('DH260507002')).toBe('Đổi hàng từ DH260507002');
    expect(formatExchangeStockExportReason('DH260507002')).toBe('Xuất kho đơn đổi #DH260507002');
  });
});
