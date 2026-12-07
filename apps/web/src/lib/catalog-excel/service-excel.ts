'use client';

import { exportMultiSheetToExcel, importExcelToAoa } from '@/lib/excel';
import type { ServiceExcelRow } from '@/lib/api/inventory.api';

export const SERVICE_EXCEL_COLUMNS = [
  { key: 'itemType', header: 'Loại danh mục*' },
  { key: 'groupCode', header: 'Mã chính*' },
  { key: 'rowType', header: 'Tính chất SP*' },
  { key: 'code', header: 'Mã dịch vụ*' },
  { key: 'name', header: 'Tên dịch vụ*' },
  { key: 'price', header: 'Giá bán' },
  { key: 'costPrice', header: 'Giá vốn' },
  { key: 'durationMinutes', header: 'Thời lượng (phút)' },
  { key: 'unit', header: 'Đơn vị' },
  { key: 'vat', header: 'VAT (%)' },
  { key: 'type', header: 'Loại dịch vụ' },
  { key: 'categoryId', header: 'Mã danh mục' },
  { key: 'description', header: 'Mô tả' },
  { key: 'isActive', header: 'Đang bán' },
  { key: 'imageUrl', header: 'Ảnh link' },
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

function findHeaderRow(aoa: any[][]) {
  const headers = new Map<string, number>();
  for (let rowIndex = 0; rowIndex < Math.min(aoa.length, 8); rowIndex += 1) {
    const candidate = new Map<string, number>();
    (aoa[rowIndex] ?? []).forEach((value, index) => {
      const normalized = normalizeHeader(value);
      if (normalized) candidate.set(normalized, index);
    });
    if (candidate.has('ma chinh') && candidate.has('ma dich vu')) {
      for (const [key, index] of candidate) headers.set(key, index);
      return { rowIndex, headers };
    }
  }
  throw new Error('Không tìm thấy dòng tiêu đề dịch vụ hợp lệ.');
}

const HEADER_KEYS = new Map(
  SERVICE_EXCEL_COLUMNS.map((column) => [normalizeHeader(column.header), column.key]),
);

export async function parseServiceExcel(file: File): Promise<ServiceExcelRow[]> {
  const aoa = await importExcelToAoa(file);
  const { rowIndex, headers } = findHeaderRow(aoa);
  const rows: ServiceExcelRow[] = [];
  for (let index = rowIndex + 1; index < aoa.length; index += 1) {
    const source = aoa[index] ?? [];
    const mapped: Record<string, unknown> = {};
    for (const [header, columnIndex] of headers) {
      const key = HEADER_KEYS.get(header);
      if (key) mapped[key] = source[columnIndex];
    }
    const row: ServiceExcelRow = {
      itemType: text(mapped.itemType),
      groupCode: text(mapped.groupCode),
      rowType: text(mapped.rowType)?.toUpperCase(),
      code: text(mapped.code),
      name: text(mapped.name),
      price: number(mapped.price),
      costPrice: number(mapped.costPrice),
      durationMinutes: number(mapped.durationMinutes),
      unit: text(mapped.unit),
      vat: number(mapped.vat),
      type: text(mapped.type),
      categoryId: text(mapped.categoryId),
      description: text(mapped.description),
      isActive: boolean(mapped.isActive),
      imageUrl: text(mapped.imageUrl),
    };
    if (Object.values(row).some((value) => value !== undefined && value !== '')) rows.push(row);
  }
  if (rows.length === 0) throw new Error('File Excel không có dòng dữ liệu dịch vụ.');
  return rows;
}

function serviceRowsForWorkbook(rows: ServiceExcelRow[]) {
  return rows.map((row) =>
    Object.fromEntries(
      SERVICE_EXCEL_COLUMNS.map(({ key, header }) => [
        header,
        row[key as keyof ServiceExcelRow] ?? '',
      ]),
    ),
  );
}

export async function exportServiceWorkbook(rows: ServiceExcelRow[], fileName = 'dich-vu.xlsx') {
  await exportMultiSheetToExcel(
    [
      { name: 'Services', rows: serviceRowsForWorkbook(rows) },
      {
        name: 'HuongDan',
        rows: [
          { Cột: 'Mã chính*', 'Ý nghĩa': 'Mã dịch vụ gốc, dùng để gom các dòng biến thể.' },
          { Cột: 'Tính chất SP*', 'Ý nghĩa': 'SERVICE cho dòng gốc, VARIANT cho biến thể.' },
        ],
      },
    ],
    fileName,
  );
}

export async function downloadServiceTemplate() {
  await exportServiceWorkbook(
    [{ itemType: 'SERVICE', groupCode: '', rowType: 'SERVICE', code: '', name: '' }],
    'mau-dich-vu.xlsx',
  );
}
