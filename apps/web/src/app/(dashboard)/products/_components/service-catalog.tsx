'use client';

import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  DataListBulkBar,
  DataListColumnPanel,
  DataListPagination,
  DataListShell,
  DataListTable,
  DataListToolbar,
  TableCheckbox,
  toolbarSelectClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list';
import { PageContainer } from '@/components/layout/PageLayout';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { useAuthorization } from '@/hooks/useAuthorization';
import { uploadApi } from '@/lib/api';
import {
  inventoryApi,
  type ServiceExcelRow,
  type ServiceImportMode,
  type ServiceImportPreviewResult,
} from '@/lib/api/inventory.api';
import { CatalogExcelActionMenu } from '@/components/catalog/CatalogExcelActionMenu';
import {
  downloadServiceTemplate,
  exportServiceWorkbook,
  parseServiceExcel,
} from '@/lib/catalog-excel/service-excel';
import { ImageCell } from './product-list.cells';

const CatalogExcelImportModal = dynamic(
  () =>
    import('@/components/catalog/CatalogExcelImportModal').then(
      (mod) => mod.CatalogExcelImportModal,
    ),
  { ssr: false },
) as typeof import('@/components/catalog/CatalogExcelImportModal').CatalogExcelImportModal;

type ServiceColumn =
  | 'image'
  | 'code'
  | 'name'
  | 'price'
  | 'duration'
  | 'unit'
  | 'inventory'
  | 'status'
  | 'actions';

const SERVICE_COLUMNS: Array<{
  id: ServiceColumn;
  label: string;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}> = [
  { id: 'image', label: 'Ảnh', width: 'w-16' },
  { id: 'code', label: 'Mã dịch vụ', minWidth: 'min-w-[120px]' },
  { id: 'name', label: 'Dịch vụ', minWidth: 'min-w-[260px]' },
  { id: 'price', label: 'Giá bán', minWidth: 'min-w-[120px]', align: 'right' },
  { id: 'duration', label: 'Thời lượng', minWidth: 'min-w-[110px]', align: 'right' },
  { id: 'unit', label: 'Đơn vị', minWidth: 'min-w-[90px]' },
  { id: 'inventory', label: 'Tồn kho', minWidth: 'min-w-[120px]' },
  { id: 'status', label: 'Trạng thái', minWidth: 'min-w-[110px]' },
  { id: 'actions', label: 'Thao tác', width: 'w-20', align: 'right' },
];

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

export function ServiceCatalog() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const canRead = hasAnyPermission(['service.read']);
  const canCreate = hasAnyPermission(['service.create']);
  const canImport = hasAnyPermission(['service.create', 'service.update']);
  const canDelete = hasAnyPermission(['service.delete']);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('active');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [vat, setVat] = useState('0');
  const [unit, setUnit] = useState('lần');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [image, setImage] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const dataListState = useDataListCore<ServiceColumn, 'status'>({
    initialColumnOrder: SERVICE_COLUMNS.map((column) => column.id),
    storageKey: 'service-list-columns-v1',
  });
  const { columnOrder, visibleColumns, orderedVisibleColumns, draggingColumnId } = dataListState;

  const servicesQuery = useQuery({
    queryKey: ['catalog-services', search],
    queryFn: () => inventoryApi.getServices({ search: search || undefined, limit: 100 }),
    enabled: canRead,
  });
  const services = useMemo(() => {
    const rawServices = servicesQuery.data?.data ?? [];
    return rawServices.filter((service: any) => {
      if (status === 'active') return service.isActive !== false;
      if (status === 'inactive') return service.isActive === false;
      return true;
    });
  }, [servicesQuery.data?.data, status]);
  const totalServices = services.length;
  const totalPages = Math.max(1, Math.ceil(totalServices / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedServices = useMemo(
    () => services.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [services, currentPage, pageSize],
  );
  const visibleRowIds = useMemo(
    () => pagedServices.map((service: any) => service.id),
    [pagedServices],
  );
  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);
  const visibleTableColumns = useMemo(
    () =>
      orderedVisibleColumns.flatMap((columnId) => {
        const col = SERVICE_COLUMNS.find((item) => item.id === columnId);
        return col ? [col] : [];
      }),
    [orderedVisibleColumns],
  );

  useEffect(() => {
    setPage(1);
  }, [search, status]);

  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories'],
    queryFn: () => inventoryApi.getCategories(),
    enabled: showCreate,
  });
  const categories = categoriesQuery.data?.data ?? categoriesQuery.data ?? [];

  const resetForm = () => {
    setName('');
    setCode('');
    setPrice('');
    setCostPrice('');
    setVat('0');
    setUnit('lần');
    setCategoryId('');
    setDescription('');
    setDurationMinutes('');
    setImage('');
  };

  const createMutation = useMutation({
    mutationFn: () =>
      inventoryApi.createService({
        name,
        code: code || undefined,
        type: 'OTHER',
        price: Number(price),
        costPrice: costPrice ? Number(costPrice) : undefined,
        vat: Number(vat) || 0,
        categoryId: categoryId || undefined,
        description: description || undefined,
        durationMinutes: durationMinutes ? Number(durationMinutes) : undefined,
        unit: unit || 'lần',
        image: image || undefined,
      }),
    onSuccess: () => {
      toast.success('Đã tạo dịch vụ');
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] });
      setShowCreate(false);
      resetForm();
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể tạo dịch vụ'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => inventoryApi.deleteService(id),
    onSuccess: () => {
      toast.success('Đã lưu trữ dịch vụ');
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] });
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message ?? 'Không thể lưu trữ dịch vụ'),
  });

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard');
  }, [authLoading, canRead, router]);

  const uploadImage = async (file: File) => {
    setImageUploading(true);
    try {
      const uploadedImage = await uploadApi.uploadImage(file, {
        scope: 'services',
        ownerType: 'SERVICE',
        ownerId: 'draft',
        fieldName: 'image',
        displayName: name || 'service',
      });
      setImage(uploadedImage);
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh, vui lòng thử lại');
    } finally {
      setImageUploading(false);
    }
  };

  const exportServices = async () => {
    try {
      const result = await inventoryApi.exportServices({ includeInactive: status !== 'active' });
      await exportServiceWorkbook(result?.data?.rows ?? []);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể xuất Excel dịch vụ.');
    }
  };

  const requestServicePreview = async (mode: ServiceImportMode, rows: ServiceExcelRow[]) => {
    const result = await inventoryApi.previewServiceImport({ mode, rows });
    return result.data as ServiceImportPreviewResult;
  };

  const commitServiceImport = async (mode: ServiceImportMode, rows: ServiceExcelRow[]) => {
    const result = await inventoryApi.commitServiceImport({ mode, rows });
    return { message: result.message };
  };

  if (!authLoading && !canRead) return null;

  return (
    <PageContainer maxWidth="full" variant="data-list">
      <DataListShell>
        <DataListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm kiếm dịch vụ..."
          filterSlot={
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className={toolbarSelectClass}
            >
              <option value="active">Đang kích hoạt</option>
              <option value="inactive">Đã lưu trữ</option>
              <option value="all">Tất cả trạng thái</option>
            </select>
          }
          columnPanelContent={
            <DataListColumnPanel
              columns={SERVICE_COLUMNS}
              columnOrder={columnOrder}
              visibleColumns={visibleColumns}
              draggingColumnId={draggingColumnId}
              onToggle={(id) => dataListState.toggleColumn(id as ServiceColumn)}
              onReorder={(sourceId, targetId) =>
                dataListState.reorderColumn(sourceId as ServiceColumn, targetId as ServiceColumn)
              }
              onDragStart={(id) => dataListState.setDraggingColumnId(id as ServiceColumn)}
              onDragEnd={() => dataListState.setDraggingColumnId(null)}
            />
          }
          extraActions={
            <div className="flex flex-wrap items-center gap-2">
              <CatalogExcelActionMenu
                canImport={canImport}
                onExport={exportServices}
                onTemplate={downloadServiceTemplate}
                onImport={() => setShowExcelImport(true)}
              />
              <button
                type="button"
                onClick={() => servicesQuery.refetch()}
                className="border-input-border bg-background-secondary text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors"
                title="Làm mới"
                aria-label="Làm mới danh sách dịch vụ"
              >
                <RefreshCw size={16} />
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className={`${uiButtonPrimaryClass} h-9 whitespace-nowrap px-3 text-[12.5px]`}
                >
                  <Plus size={16} /> Thêm dịch vụ
                </button>
              )}
            </div>
          }
        />

        <DataListTable
          columns={visibleTableColumns}
          isLoading={servicesQuery.isLoading}
          isEmpty={pagedServices.length === 0}
          emptyText="Chưa có dịch vụ"
          allSelected={allVisibleSelected}
          onSelectAll={toggleSelectAllVisible}
          bulkBar={
            selectedRowIds.size > 0 ? (
              <DataListBulkBar selectedCount={selectedRowIds.size} onClear={clearSelection}>
                <span className="text-foreground-muted text-xs font-medium">
                  Đã chọn {selectedRowIds.size} dịch vụ
                </span>
              </DataListBulkBar>
            ) : undefined
          }
          footer={
            <DataListPagination
              page={currentPage}
              totalPages={totalPages}
              pageSize={pageSize}
              total={totalServices}
              rangeStart={totalServices === 0 ? 0 : (currentPage - 1) * pageSize + 1}
              rangeEnd={Math.min(totalServices, currentPage * pageSize)}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              attachedToTable
              totalItemText={
                <p className="text-foreground-muted shrink-0 text-xs">
                  Tổng <strong className="text-foreground-base">{totalServices}</strong> dịch vụ
                </p>
              }
            />
          }
        >
          {pagedServices.map((service: any) => {
            const duration = service.durationMinutes ?? service.duration;
            const isSelected = selectedRowIds.has(service.id);
            return (
              <tr
                key={service.id}
                className="border-border/60 hover:bg-background-tertiary/50 border-b align-middle transition-colors"
              >
                <td className="px-4 py-1.5">
                  <TableCheckbox
                    checked={isSelected}
                    onCheckedChange={(_, shiftKey) => toggleRowSelection(service.id, shiftKey)}
                  />
                </td>
                {orderedVisibleColumns.map((columnId) => {
                  switch (columnId) {
                    case 'image':
                      return (
                        <td key={columnId} className="px-3 py-1.5">
                          <ImageCell image={service.image} size="sm" />
                        </td>
                      );
                    case 'code':
                      return (
                        <td key={columnId} className="px-3 py-1.5 font-mono text-[12.5px]">
                          {service.code || '—'}
                        </td>
                      );
                    case 'name':
                      return (
                        <td
                          key={columnId}
                          className="min-w-[260px] px-3 py-1.5 text-[13px] font-semibold"
                        >
                          <Link
                            href={`/products/services/${service.id}`}
                            className="hover:text-primary-500 block truncate transition-colors"
                          >
                            {service.name}
                          </Link>
                        </td>
                      );
                    case 'price':
                      return (
                        <td
                          key={columnId}
                          className="text-primary-600 dark:text-primary-400 whitespace-nowrap px-3 py-1.5 text-right text-[13px] font-semibold tabular-nums"
                        >
                          {formatMoney(Number(service.price ?? service.basePrice ?? 0))}
                        </td>
                      );
                    case 'duration':
                      return (
                        <td
                          key={columnId}
                          className="whitespace-nowrap px-3 py-1.5 text-right text-[13px] tabular-nums"
                        >
                          {duration ? `${duration} phút` : '—'}
                        </td>
                      );
                    case 'unit':
                      return (
                        <td key={columnId} className="px-3 py-1.5 text-[13px]">
                          {service.unit || 'lần'}
                        </td>
                      );
                    case 'inventory':
                      return (
                        <td
                          key={columnId}
                          className="text-foreground-muted px-3 py-1.5 text-[13px]"
                        >
                          Không áp dụng
                        </td>
                      );
                    case 'status':
                      return (
                        <td key={columnId} className="px-3 py-1.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${service.isActive === false ? 'bg-background-tertiary text-foreground-muted' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}
                          >
                            {service.isActive === false ? 'Lưu trữ' : 'Đang bán'}
                          </span>
                        </td>
                      );
                    case 'actions':
                      return (
                        <td key={columnId} className="px-3 py-1.5 text-right">
                          {canDelete && service.isActive !== false && (
                            <button
                              type="button"
                              onClick={() => deleteMutation.mutate(service.id)}
                              className="border-border text-foreground-muted inline-flex h-7 w-7 items-center justify-center rounded-lg border hover:border-red-500/40 hover:text-red-600"
                              title="Lưu trữ dịch vụ"
                              aria-label="Lưu trữ dịch vụ"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      );
                  }
                })}
              </tr>
            );
          })}
        </DataListTable>
      </DataListShell>

      <AppDialog
        open={showCreate}
        onOpenChange={(open) => {
          if (!open) setShowCreate(false);
        }}
        title="Thêm dịch vụ"
        description="Dịch vụ không trừ tồn kho khi bán."
        maxWidth="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={
                createMutation.isPending ||
                imageUploading ||
                !name.trim() ||
                !price ||
                Number(price) < 0
              }
              onClick={() => createMutation.mutate()}
              className={uiButtonPrimaryClass}
            >
              {createMutation.isPending && <Loader2 className="animate-spin" size={15} />} Lưu dịch
              vụ
            </button>
          </>
        }
      >
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            Tên dịch vụ
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Mã dịch vụ
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Giá bán
            <input
              type="number"
              min="0"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Thời lượng (phút)
            <input
              type="number"
              min="0"
              value={durationMinutes}
              onChange={(event) => setDurationMinutes(event.target.value)}
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Đơn vị
            <input
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Giá vốn
            <input
              type="number"
              min="0"
              value={costPrice}
              onChange={(event) => setCostPrice(event.target.value)}
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            VAT (%)
            <input
              type="number"
              min="0"
              value={vat}
              onChange={(event) => setVat(event.target.value)}
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Danh mục
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className={`${uiSelectClass} mt-1`}
            >
              <option value="">Không chọn danh mục</option>
              {Array.isArray(categories) &&
                categories.map((category: any) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            <span>Ảnh dịch vụ</span>
            <div className="border-border bg-background-tertiary/50 mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3">
              {image ? (
                <Image
                  src={image}
                  alt="Ảnh dịch vụ"
                  width={64}
                  height={64}
                  unoptimized
                  className="h-16 w-16 rounded-lg object-cover"
                />
              ) : (
                <div className="bg-background-secondary text-foreground-muted flex h-16 w-16 items-center justify-center rounded-lg">
                  <ImagePlus size={22} />
                </div>
              )}
              <label className="border-border bg-background-secondary text-foreground-base hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={imageUploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadImage(file);
                  }}
                />
              </label>
            </div>
          </div>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            Mô tả
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={`${uiTextareaClass} mt-1 min-h-20`}
            />
          </label>
        </div>
      </AppDialog>

      <CatalogExcelImportModal<ServiceExcelRow[]>
        isOpen={showExcelImport}
        title="Nhập dịch vụ từ Excel"
        description="Dùng Mã chính để gom dòng dịch vụ gốc và các biến thể."
        helperText={[
          'Dòng gốc dùng Tính chất SP = SERVICE.',
          'Dòng biến thể dùng Tính chất SP = VARIANT.',
          'Mã dòng của biến thể phải là duy nhất trong hệ thống.',
        ]}
        onClose={() => setShowExcelImport(false)}
        parseFile={parseServiceExcel}
        requestPreview={requestServicePreview}
        commit={commitServiceImport}
        onSuccess={() => {
          void servicesQuery.refetch();
        }}
      />
    </PageContainer>
  );
}
