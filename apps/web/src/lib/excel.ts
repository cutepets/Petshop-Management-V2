/**
 * excel.ts — Lazy-loaded ExcelJS helper
 * Dynamically imports `exceljs` only when users actually export or import .xlsx files,
 * removing ~900KB+ from initial page bundles.
 */
import type ExcelJS from 'exceljs';

type Row = Record<string, string | number | boolean | null | undefined>;

async function loadExcelJs() {
  const mod = await import('exceljs');
  return mod.default;
}

/**
 * Export a JSON array to a single-sheet .xlsx file and trigger browser download.
 */
export async function exportJsonToExcel(
  rows: Row[],
  sheetName: string,
  fileName: string,
): Promise<void> {
  if (rows.length === 0) return;

  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  const sheet = workbook.addWorksheet(sheetName);

  const headers = Object.keys(rows[0]!);
  sheet.addRow(headers);

  for (const row of rows) {
    sheet.addRow(headers.map((h) => row[h] ?? ''));
  }

  await triggerDownload(workbook, fileName);
}

/**
 * Export multiple named sheets from JSON arrays.
 */
export async function exportMultiSheetToExcel(
  sheets: Array<{ name: string; rows: Row[] }>,
  fileName: string,
): Promise<void> {
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();

  for (const { name, rows } of sheets) {
    const sheet = workbook.addWorksheet(name);
    if (rows.length === 0) continue;
    const headers = Object.keys(rows[0]!);
    sheet.addRow(headers);
    for (const row of rows) {
      sheet.addRow(headers.map((h) => row[h] ?? ''));
    }
  }

  await triggerDownload(workbook, fileName);
}

/**
 * Export raw array-of-arrays (like XLSX.utils.aoa_to_sheet) to a single sheet.
 */
export async function exportAoaToExcel(
  data: Array<Array<string | number | boolean | null | undefined>>,
  sheetName: string,
  fileName: string,
  colWidths?: number[],
): Promise<void> {
  const Excel = await loadExcelJs();
  const workbook = new Excel.Workbook();
  const sheet = workbook.addWorksheet(sheetName);

  for (const row of data) {
    sheet.addRow(row);
  }

  if (colWidths) {
    sheet.columns = colWidths.map((width) => ({ width }));
  }

  await triggerDownload(workbook, fileName);
}

/**
 * Read the first sheet of an Excel File into an Array of Arrays.
 */
export async function importExcelToAoa(file: File): Promise<any[][]> {
  const [Excel, arrayBuffer] = await Promise.all([loadExcelJs(), file.arrayBuffer()]);
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const result: any[][] = [];

  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const rowValues = Array.isArray(row.values) ? row.values.slice(1) : [];
    const mapped = rowValues.map((cell: any) => {
      if (cell && typeof cell === 'object' && cell.result !== undefined) {
        return cell.result;
      }
      return cell;
    });

    if (mapped.length > 0) {
      result.push(mapped);
    }
  });

  return result;
}

export async function importExcelSheetsToAoa(file: File): Promise<Record<string, any[][]>> {
  const [Excel, arrayBuffer] = await Promise.all([loadExcelJs(), file.arrayBuffer()]);
  const workbook = new Excel.Workbook();
  await workbook.xlsx.load(arrayBuffer);
  const result: Record<string, any[][]> = {};

  for (const worksheet of workbook.worksheets) {
    const rows: any[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      const mapped = values.map((cell: any) =>
        cell && typeof cell === 'object' && cell.result !== undefined ? cell.result : cell,
      );
      if (mapped.length > 0) rows.push(mapped);
    });
    result[worksheet.name] = rows;
  }

  return result;
}

// ── Internal ────────────────────────────────────────────────────────────────

async function triggerDownload(workbook: ExcelJS.Workbook, fileName: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
