'use client';

import { exportMultiSheetToExcel, importExcelSheetsToAoa } from '@/lib/excel';
import type { ComboComponentExcelRow, ComboExcelRow } from '@/lib/api/combo.api';

export const COMBO_EXCEL_COLUMNS = [
  { key: 'itemType', header: 'Loại danh mục*' },
  { key: 'groupCode', header: 'Mã chính*' },
  { key: 'name', header: 'Tên Combo*' },
  { key: 'description', header: 'Mô tả' },
  { key: 'categoryId', header: 'Mã danh mục' },
  { key: 'isActive', header: 'Đang bán' },
  { key: 'imageUrl', header: 'Ảnh link' },
  { key: 'version', header: 'Mã phiên bản' },
  { key: 'basePrice', header: 'Giá bán' },
  { key: 'vat', header: 'VAT (%)' },
  { key: 'priceMode', header: 'Chế độ giá' },
  { key: 'priceBookPrices', header: 'Giá bảng giá (JSON)' },
] as const;

export const COMBO_COMPONENT_COLUMNS = [
  { key: 'groupCode', header: 'Mã chính*' },
  { key: 'version', header: 'Mã phiên bản*' },
  { key: 'componentSku', header: 'SKU thành phần*' },
  { key: 'quantity', header: 'Số lượng*' },
  { key: 'sortOrder', header: 'Thứ tự' },
] as const;

function normalizeHeader(value: unknown) {
  return `${value ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\*/g, '')
    .trim()
    .toLowerCase();
}

function text(value: unknown) {
  const normalized = `${value ?? ''}`.trim();
  return normalized || undefined;
}
function number(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(`${value}`.replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}
function boolean(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const normalized = `${value}`.trim().toLowerCase();
  if (
    ['true', '1', 'yes', 'y', 'x', 'active', 'dang ban', 'đang bán', 'co', 'có'].includes(
      normalized,
    )
  )
    return true;
  if (
    ['false', '0', 'no', 'n', 'inactive', 'ngung ban', 'ngừng bán', 'khong', 'không'].includes(
      normalized,
    )
  )
    return false;
  return undefined;
}

function readSheet(
  aoa: any[][],
  columns: ReadonlyArray<{ key: string; header: string }>,
  required: string[],
) {
  const headerKeys = new Map(columns.map((column) => [normalizeHeader(column.header), column.key]));
  for (let rowIndex = 0; rowIndex < Math.min(aoa.length, 8); rowIndex += 1) {
    const indexes = new Map<string, number>();
    (aoa[rowIndex] ?? []).forEach((value, index) => {
      const key = headerKeys.get(normalizeHeader(value));
      if (key) indexes.set(key, index);
    });
    if (required.every((key) => indexes.has(key))) return { rowIndex, indexes };
  }
  throw new Error('Không tìm thấy dòng tiêu đề Combo hợp lệ.');
}

export type ParsedComboExcel = { rows: ComboExcelRow[]; components: ComboComponentExcelRow[] };

export async function parseComboExcel(file: File): Promise<ParsedComboExcel> {
  const sheets = await importExcelSheetsToAoa(file);
  const sheetNames = Object.keys(sheets).filter((name) => !/^huongdan$/i.test(name));
  const masterAoa = sheets.Combos ?? sheets[sheetNames[0] ?? ''] ?? [];
  const componentAoa = sheets.ComboComponents ?? sheets[sheetNames[1] ?? ''] ?? [];
  const masterHeader = readSheet(masterAoa, COMBO_EXCEL_COLUMNS, ['groupCode', 'name']);
  const rows: ComboExcelRow[] = [];
  for (let index = masterHeader.rowIndex + 1; index < masterAoa.length; index += 1) {
    const source = masterAoa[index] ?? [];
    const value = (key: string) => source[masterHeader.indexes.get(key) ?? -1];
    const row: ComboExcelRow = {
      itemType: text(value('itemType')),
      groupCode: text(value('groupCode')),
      name: text(value('name')),
      description: text(value('description')),
      categoryId: text(value('categoryId')),
      isActive: boolean(value('isActive')),
      imageUrl: text(value('imageUrl')),
      version: number(value('version')),
      basePrice: number(value('basePrice')),
      vat: number(value('vat')),
      priceMode: text(value('priceMode')),
      priceBookPrices: text(value('priceBookPrices')),
    };
    if (Object.values(row).some((cell) => cell !== undefined && cell !== '')) rows.push(row);
  }
  if (rows.length === 0) throw new Error('File Excel không có dòng Combo.');

  const componentHeader = readSheet(componentAoa, COMBO_COMPONENT_COLUMNS, [
    'groupCode',
    'componentSku',
    'quantity',
  ]);
  const components: ComboComponentExcelRow[] = [];
  for (let index = componentHeader.rowIndex + 1; index < componentAoa.length; index += 1) {
    const source = componentAoa[index] ?? [];
    const value = (key: string) => source[componentHeader.indexes.get(key) ?? -1];
    const row: ComboComponentExcelRow = {
      groupCode: text(value('groupCode')),
      version: number(value('version')),
      componentSku: text(value('componentSku')),
      quantity: number(value('quantity')),
      sortOrder: number(value('sortOrder')),
    };
    if (Object.values(row).some((cell) => cell !== undefined && cell !== '')) components.push(row);
  }
  return { rows, components };
}

function mapRows(rows: ComboExcelRow[]) {
  return rows.map((row) =>
    Object.fromEntries(
      COMBO_EXCEL_COLUMNS.map(({ key, header }) => [header, row[key as keyof ComboExcelRow] ?? '']),
    ),
  );
}
function mapComponents(rows: ComboComponentExcelRow[]) {
  return rows.map((row) =>
    Object.fromEntries(
      COMBO_COMPONENT_COLUMNS.map(({ key, header }) => [
        header,
        row[key as keyof ComboComponentExcelRow] ?? '',
      ]),
    ),
  );
}

export async function exportComboWorkbook(
  rows: ComboExcelRow[],
  components: ComboComponentExcelRow[],
  fileName = 'combo.xlsx',
) {
  await exportMultiSheetToExcel(
    [
      { name: 'Combos', rows: mapRows(rows) },
      { name: 'ComboComponents', rows: mapComponents(components) },
      {
        name: 'HuongDan',
        rows: [
          { Cột: 'Combos', 'Ý nghĩa': 'Một dòng cho mỗi Combo và phiên bản đang bán.' },
          { Cột: 'ComboComponents', 'Ý nghĩa': 'Mỗi dòng là một SKU thành phần của Combo.' },
        ],
      },
    ],
    fileName,
  );
}

export async function downloadComboTemplate() {
  await exportComboWorkbook(
    [
      {
        itemType: 'COMBO',
        groupCode: '',
        name: '',
        version: 1,
        basePrice: 0,
        vat: 0,
        priceMode: 'FIXED',
      },
    ],
    [{ groupCode: '', version: 1, componentSku: '', quantity: 1, sortOrder: 0 }],
    'mau-combo.xlsx',
  );
}
