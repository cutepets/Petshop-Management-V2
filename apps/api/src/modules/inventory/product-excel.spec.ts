import { analyzeProductExcelRows, deriveProductExcelRowType } from './product-excel';

describe('product Excel row type inference', () => {
  it('infers conversion rows from source SKU and conversion rate', () => {
    expect(deriveProductExcelRowType()).toBe('VARIANT');
    expect(deriveProductExcelRowType('BASE-SKU')).toBe('CONVERSION');
    expect(deriveProductExcelRowType(undefined, 12)).toBe('CONVERSION');

    const analysis = analyzeProductExcelRows(
      [
        { groupCode: 'P-01', sku: 'BASE-SKU', productName: 'Product', rowUnit: 'g' },
        {
          groupCode: 'P-01',
          sku: 'BOX-SKU',
          productName: 'Product',
          rowUnit: 'hộp',
          sourceSku: 'BASE-SKU',
          conversionRate: 12,
        },
      ],
      {
        mode: 'create',
        includedColumns: [
          'groupCode',
          'sku',
          'productName',
          'rowUnit',
          'sourceSku',
          'conversionRate',
        ],
      },
    );

    expect(analysis.normalizedRows.map((row) => row.rowType)).toEqual(['VARIANT', 'CONVERSION']);
    expect(analysis.groups[0]?.groupMessages).toEqual([]);
    expect(Array.from(analysis.groups[0]?.rowMessages.values() ?? []).flat()).toEqual([]);
  });

  it('rejects a partial conversion pair', () => {
    const analysis = analyzeProductExcelRows(
      [
        {
          groupCode: 'P-01',
          sku: 'BOX-SKU',
          productName: 'Product',
          rowUnit: 'hộp',
          sourceSku: 'BASE-SKU',
        },
      ],
      {
        mode: 'create',
        includedColumns: [
          'groupCode',
          'sku',
          'productName',
          'rowUnit',
          'sourceSku',
          'conversionRate',
        ],
      },
    );

    expect(analysis.normalizedRows[0]?.rowType).toBe('CONVERSION');
    expect(
      Array.from(analysis.groups[0]?.rowMessages.values() ?? []).flat().length,
    ).toBeGreaterThan(0);
  });
});
