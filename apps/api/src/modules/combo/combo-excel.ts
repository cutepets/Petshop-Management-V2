export type ComboImportMode = 'update' | 'create';

export interface ComboExcelRow {
  itemType?: string | null;
  groupCode?: string | null;
  name?: string | null;
  description?: string | null;
  categoryId?: string | null;
  isActive?: boolean | string | number | null;
  imageUrl?: string | null;
  version?: number | string | null;
  basePrice?: number | string | null;
  vat?: number | string | null;
  priceMode?: string | null;
  priceBookPrices?: string | null;
}

export interface ComboComponentExcelRow {
  groupCode?: string | null;
  version?: number | string | null;
  componentSku?: string | null;
  quantity?: number | string | null;
  sortOrder?: number | string | null;
}

export interface ComboExportRequest {
  includeInactive?: boolean;
}

export interface ComboImportRequest {
  mode: ComboImportMode;
  rows: ComboExcelRow[];
  components: ComboComponentExcelRow[];
}

export interface ComboImportPreviewItem {
  rowNumber: number;
  groupCode: string;
  version: number;
  action: 'create' | 'update' | 'skip';
  messages: string[];
}

export interface ComboImportPreviewResult {
  mode: ComboImportMode;
  canCommit: boolean;
  summary: {
    totalRows: number;
    validRows: number;
    skippedRows: number;
    errorCount: number;
    warningCount: number;
    groupCount: number;
    componentCount: number;
    createCount: number;
    updateCount: number;
    skipCount: number;
  };
  items: ComboImportPreviewItem[];
  groups: Array<{
    groupCode: string;
    rowCount: number;
    componentCount: number;
    valid: boolean;
    action: 'create' | 'update' | 'skip';
    messages: string[];
  }>;
}
