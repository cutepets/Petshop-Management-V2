import { api } from '@/lib/api';

export type ComboComponentPayload = {
  productId: string;
  productVariantId?: string;
  quantity: number;
  sortOrder?: number;
};

export type ComboVersionPayload = {
  priceMode?: 'FIXED' | 'FIXED_PLUS_ADJUSTMENT';
  basePrice: number;
  priceBookPrices?: string;
  vat?: number;
  components: ComboComponentPayload[];
};

export type ComboImportMode = 'update' | 'create';
export type ComboExcelRow = {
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
};
export type ComboComponentExcelRow = {
  groupCode?: string | null;
  version?: number | string | null;
  componentSku?: string | null;
  quantity?: number | string | null;
  sortOrder?: number | string | null;
};
export type ComboImportPayload = {
  mode: ComboImportMode;
  rows: ComboExcelRow[];
  components: ComboComponentExcelRow[];
};
export type ComboImportPreviewResult = {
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
  items: Array<{
    rowNumber: number;
    groupCode: string;
    version: number;
    action: 'create' | 'update' | 'skip';
    messages: string[];
  }>;
  groups: Array<{
    groupCode: string;
    rowCount: number;
    componentCount: number;
    valid: boolean;
    action: 'create' | 'update' | 'skip';
    messages: string[];
  }>;
};

export const comboApi = {
  list: (params?: { q?: string; includeInactive?: boolean }) =>
    api
      .get<{ items: any[]; total: number }>('/combos', { params })
      .then((response) => response.data),
  exportExcel: (body: { includeInactive?: boolean } = {}) =>
    api.post('/combos/export', body).then((response) => response.data),
  previewExcelImport: (payload: ComboImportPayload) =>
    api
      .post<{ success: boolean; data: ComboImportPreviewResult }>('/combos/import/preview', payload)
      .then((response) => response.data),
  commitExcelImport: (payload: ComboImportPayload) =>
    api
      .post<{ success: boolean; data: ComboImportPreviewResult; message?: string }>(
        '/combos/import/commit',
        payload,
      )
      .then((response) => response.data),
  get: (id: string) => api.get(`/combos/${id}`).then((response) => response.data),
  create: (payload: {
    code: string;
    name: string;
    description?: string;
    image?: string;
    isActive?: boolean;
  }) => api.post('/combos', payload).then((response) => response.data),
  update: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/combos/${id}`, payload).then((response) => response.data),
  archive: (id: string) => api.delete(`/combos/${id}`).then((response) => response.data),
  createVersion: (id: string, payload: ComboVersionPayload) =>
    api.post(`/combos/${id}/versions`, payload).then((response) => response.data),
  availability: (id: string, branchId?: string | null) =>
    api
      .get(`/combos/${id}/availability`, { params: branchId ? { branchId } : undefined })
      .then((response) => response.data),
  salesHistory: (id: string, params?: { page?: number; limit?: number }) =>
    api.get(`/combos/${id}/sales-history`, { params }).then((response) => response.data),
};
