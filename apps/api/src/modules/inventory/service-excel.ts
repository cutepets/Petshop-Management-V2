export const SERVICE_EXCEL_ROW_TYPES = ['SERVICE', 'VARIANT'] as const;
export type ServiceExcelRowType = (typeof SERVICE_EXCEL_ROW_TYPES)[number];
export type ServiceImportMode = 'update' | 'create';

export interface ServiceExcelRow {
  itemType?: string | null;
  groupCode?: string | null;
  rowType?: ServiceExcelRowType | string | null;
  code?: string | null;
  name?: string | null;
  price?: number | string | null;
  costPrice?: number | string | null;
  durationMinutes?: number | string | null;
  unit?: string | null;
  vat?: number | string | null;
  type?: string | null;
  categoryId?: string | null;
  description?: string | null;
  isActive?: boolean | string | number | null;
  imageUrl?: string | null;
}

export interface ServiceExportRequest {
  includeInactive?: boolean;
}

export interface ServiceImportRequest {
  mode: ServiceImportMode;
  rows: ServiceExcelRow[];
}

export interface ServiceImportPreviewItem {
  rowNumber: number;
  groupCode: string;
  code: string;
  rowType: ServiceExcelRowType;
  action: 'create' | 'update' | 'skip';
  messages: string[];
}

export interface ServiceImportPreviewResult {
  mode: ServiceImportMode;
  canCommit: boolean;
  summary: {
    totalRows: number;
    validRows: number;
    skippedRows: number;
    errorCount: number;
    warningCount: number;
    groupCount: number;
    createCount: number;
    updateCount: number;
    skipCount: number;
  };
  items: ServiceImportPreviewItem[];
  groups: Array<{
    groupCode: string;
    rowCount: number;
    valid: boolean;
    action: 'create' | 'update' | 'skip';
    messages: string[];
  }>;
}
