'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Camera,
  List,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { settingsApi } from '@/lib/api';
import {
  equipmentApi,
  type EquipmentItem,
  type EquipmentPayload,
  type EquipmentStatus,
} from '@/lib/equipment';
import { useEquipmentAccess } from './use-equipment-access';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  FormField,
  FormGrid,
  FormSection,
  FormWorkspace,
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import {
  DataListColumnPanel,
  DataListFilterPanel,
  DataListPagination,
  DataListShell,
  DataListTable,
  DataListToolbar,
  FilterField,
  filterSelectClass,
  toolbarSelectClass,
  useDataListCore,
} from '@petshop/ui/data-list';

type BranchOption = {
  id: string;
  code: string;
  name: string;
};

type EquipmentFormState = {
  code: string;
  name: string;
  model: string;
  categoryId: string;
  status: EquipmentStatus;
  imageUrl: string;
  serialNumber: string;
  purchaseDate: string;
  inServiceDate: string;
  warrantyUntil: string;
  purchaseValue: string;
  branchId: string;
  locationPresetId: string;
  holderName: string;
  note: string;
};

type DisplayColumnId =
  | 'code'
  | 'name'
  | 'category'
  | 'branch'
  | 'location'
  | 'holder'
  | 'warrantyUntil'
  | 'purchaseValue'
  | 'status'
  | 'actions';

type PinFilterId = 'status' | 'branch' | 'category';

const COLUMN_OPTIONS: Array<{
  id: DisplayColumnId;
  label: string;
  sortable?: boolean;
  width?: string;
  minWidth?: string;
  align?: 'left' | 'center' | 'right';
}> = [
  { id: 'code', label: 'Mã', sortable: true, width: 'w-28' },
  { id: 'name', label: 'Thiết bị', sortable: true, minWidth: 'min-w-[220px]' },
  { id: 'category', label: 'Loại', sortable: true, width: 'w-36' },
  { id: 'branch', label: 'Chi nhánh', sortable: true, width: 'w-36' },
  { id: 'location', label: 'Vị trí', width: 'w-40' },
  { id: 'holder', label: 'Người dùng', width: 'w-36' },
  { id: 'warrantyUntil', label: 'Bảo hành', sortable: true, width: 'w-32' },
  { id: 'purchaseValue', label: 'Giá trị', sortable: true, width: 'w-32', align: 'right' },
  { id: 'status', label: 'Trạng thái', sortable: true, width: 'w-32' },
  { id: 'actions', label: 'Thao tác', width: 'w-32', align: 'right' },
];

const SORTABLE_COLUMNS = new Set<DisplayColumnId>(
  COLUMN_OPTIONS.filter((col) => col.sortable).map((col) => col.id),
);

const STATUS_OPTIONS: Array<{ value: EquipmentStatus; label: string }> = [
  { value: 'IN_USE', label: 'Đang dùng' },
  { value: 'STANDBY', label: 'Dự phòng' },
  { value: 'MAINTENANCE', label: 'Bảo trì' },
  { value: 'BROKEN', label: 'Hỏng' },
  { value: 'LIQUIDATED', label: 'Thanh lý' },
];

function getEmptyForm(branchId = ''): EquipmentFormState {
  return {
    code: '',
    name: '',
    model: '',
    categoryId: '',
    status: 'IN_USE',
    imageUrl: '',
    serialNumber: '',
    purchaseDate: '',
    inServiceDate: '',
    warrantyUntil: '',
    purchaseValue: '',
    branchId,
    locationPresetId: '',
    holderName: '',
    note: '',
  };
}

function toPayload(form: EquipmentFormState): EquipmentPayload {
  return {
    code: form.code.trim() || undefined,
    name: form.name.trim(),
    model: form.model.trim() || null,
    categoryId: form.categoryId || null,
    status: form.status,
    imageUrl: form.imageUrl.trim() || null,
    serialNumber: form.serialNumber.trim() || null,
    purchaseDate: form.purchaseDate || null,
    inServiceDate: form.inServiceDate || null,
    warrantyUntil: form.warrantyUntil || null,
    purchaseValue: form.purchaseValue ? Number(form.purchaseValue) : null,
    branchId: form.branchId || null,
    locationPresetId: form.locationPresetId || null,
    holderName: form.holderName.trim() || null,
    note: form.note.trim() || null,
  };
}

function formatCurrency(value?: number | null) {
  if (!value) return '—';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('vi-VN');
}

function statusBadgeClass(status: EquipmentStatus) {
  switch (status) {
    case 'IN_USE':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'STANDBY':
      return 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300';
    case 'MAINTENANCE':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'BROKEN':
      return 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300';
    case 'LIQUIDATED':
      return 'border-border bg-background-tertiary text-foreground-muted';
  }
}

export function EquipmentWorkspace({ initialDraftCode }: { initialDraftCode?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'equipment' | 'config'>('equipment');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<EquipmentStatus | ''>('');
  const [branchFilter, setBranchFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [warrantyOnly, setWarrantyOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isCreateOpen, setIsCreateOpen] = useState(Boolean(initialDraftCode));
  const [form, setForm] = useState<EquipmentFormState>(getEmptyForm());
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '' });
  const [locationForm, setLocationForm] = useState({ branchId: '', name: '', description: '' });

  const {
    allowedBranches,
    isLoading: isAuthLoading,
    canRead,
    canCreate,
    canArchive,
    canScan,
    canConfig,
    canReadBranches,
    canAccessWorkspace,
  } = useEquipmentAccess();
  const canViewEquipmentTab = canRead || canCreate;

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((col) => col.id),
    initialVisibleColumns: [
      'code',
      'name',
      'branch',
      'location',
      'warrantyUntil',
      'purchaseValue',
      'status',
      'actions',
    ],
    initialTopFilterVisibility: { status: true, branch: true, category: false },
    storageKey: 'equipment-list-columns-v1',
  });
  const {
    topFilterVisibility,
    columnSort,
    orderedVisibleColumns,
    visibleColumns,
    columnOrder,
    draggingColumnId,
  } = dataListState;

  const branchesQuery = useQuery({
    queryKey: ['branches', canReadBranches ? 'settings' : 'auth'],
    queryFn: async () =>
      canReadBranches
        ? ((await settingsApi.getBranches()) as BranchOption[])
        : (allowedBranches.map((branch) => ({
            id: branch.id,
            code: '',
            name: branch.name,
          })) as BranchOption[]),
    enabled: canAccessWorkspace,
  });

  const categoriesQuery = useQuery({
    queryKey: ['equipment-categories'],
    queryFn: equipmentApi.getCategories,
    enabled: canRead || canCreate || canConfig,
  });

  const locationsQuery = useQuery({
    queryKey: ['equipment-locations', form.branchId || branchFilter || 'all'],
    queryFn: () => equipmentApi.getLocations(form.branchId || branchFilter || undefined),
    enabled: canRead || canCreate || canConfig,
  });

  const equipmentsQuery = useQuery({
    queryKey: ['equipments', search, status, branchFilter, categoryFilter, warrantyOnly],
    queryFn: () =>
      equipmentApi.list({
        search: search || undefined,
        status,
        branchId: branchFilter || undefined,
        categoryId: categoryFilter || undefined,
        warrantyWindowDays: warrantyOnly ? 30 : undefined,
      }),
    enabled: canRead,
  });

  const createMutation = useMutation({
    mutationFn: (payload: EquipmentPayload) => equipmentApi.create(payload),
    onSuccess: () => {
      toast.success('Đã tạo thiết bị');
      queryClient.invalidateQueries({ queryKey: ['equipments'] });
      setForm(getEmptyForm(branchFilter));
      setIsCreateOpen(false);
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể tạo thiết bị');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => equipmentApi.archive(id),
    onSuccess: () => {
      toast.success('Đã lưu trữ thiết bị');
      queryClient.invalidateQueries({ queryKey: ['equipments'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể lưu trữ thiết bị');
    },
  });

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      equipmentApi.createCategory({
        name: categoryForm.name.trim(),
        description: categoryForm.description.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Đã thêm loại thiết bị');
      setCategoryForm({ name: '', description: '' });
      queryClient.invalidateQueries({ queryKey: ['equipment-categories'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể thêm loại thiết bị');
    },
  });

  const createLocationMutation = useMutation({
    mutationFn: () =>
      equipmentApi.createLocation({
        branchId: locationForm.branchId,
        name: locationForm.name.trim(),
        description: locationForm.description.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Đã thêm preset vị trí');
      setLocationForm({ branchId: locationForm.branchId, name: '', description: '' });
      queryClient.invalidateQueries({ queryKey: ['equipment-locations'] });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || 'Không thể thêm preset vị trí');
    },
  });

  const handlePrepareCreate = async () => {
    setIsCreateOpen(true);
    try {
      const code = await equipmentApi.suggestNextCode();
      setForm((current) => ({
        ...getEmptyForm(current.branchId || branchFilter),
        code,
        branchId: current.branchId || branchFilter,
      }));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể lấy mã tiếp theo');
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('Tên thiết bị là bắt buộc');
      return;
    }
    if (!form.branchId) {
      toast.error('Chi nhánh là bắt buộc');
      return;
    }
    await createMutation.mutateAsync(toPayload(form));
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const url = await equipmentApi.uploadImage(file, form.name || form.code || 'equipment');
      setForm((current) => ({ ...current, imageUrl: url }));
      toast.success('Đã upload ảnh thiết bị');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể upload ảnh');
    } finally {
      event.target.value = '';
    }
  };

  const items = useMemo(() => equipmentsQuery.data?.data ?? [], [equipmentsQuery.data?.data]);
  const categories = categoriesQuery.data ?? [];
  const branches = branchesQuery.data ?? [];
  const locations = locationsQuery.data ?? [];

  const sortedItems = useMemo(() => {
    if (!columnSort.columnId || !columnSort.direction) return items;
    const factor = columnSort.direction === 'asc' ? 1 : -1;
    return [...items].sort((a: EquipmentItem, b: EquipmentItem) => {
      switch (columnSort.columnId) {
        case 'code':
          return a.code.localeCompare(b.code) * factor;
        case 'name':
          return a.name.localeCompare(b.name) * factor;
        case 'category':
          return (a.category?.name ?? '').localeCompare(b.category?.name ?? '') * factor;
        case 'branch':
          return (a.branch?.name ?? '').localeCompare(b.branch?.name ?? '') * factor;
        case 'warrantyUntil':
          return (
            ((a.warrantyUntil ? new Date(a.warrantyUntil).getTime() : 0) -
              (b.warrantyUntil ? new Date(b.warrantyUntil).getTime() : 0)) *
            factor
          );
        case 'purchaseValue':
          return (Number(a.purchaseValue ?? 0) - Number(b.purchaseValue ?? 0)) * factor;
        case 'status':
          return a.status.localeCompare(b.status) * factor;
        default:
          return 0;
      }
    });
  }, [items, columnSort]);

  const total = sortedItems.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const paginatedItems = useMemo(
    () => sortedItems.slice((page - 1) * pageSize, page * pageSize),
    [sortedItems, page, pageSize],
  );
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, page * pageSize);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    if (!initialDraftCode) return;
    setForm((current) => ({
      ...current,
      code: initialDraftCode,
    }));
    setIsCreateOpen(true);
  }, [initialDraftCode]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (canAccessWorkspace) return;
    router.replace('/dashboard');
  }, [canAccessWorkspace, isAuthLoading, router]);

  useEffect(() => {
    if (!canViewEquipmentTab && canConfig) {
      setActiveTab('config');
      return;
    }

    if (activeTab === 'config' && !canConfig) {
      setActiveTab('equipment');
    }
  }, [activeTab, canConfig, canViewEquipmentTab]);

  const activeColumns = useMemo(
    () =>
      orderedVisibleColumns.map((id) => ({
        ...COLUMN_OPTIONS.find((col) => col.id === id)!,
        id,
      })),
    [orderedVisibleColumns],
  );

  const pageTabs = useMemo<PageTabItem[]>(() => {
    const nextTabs: PageTabItem[] = [];
    if (canViewEquipmentTab) {
      nextTabs.push({
        id: 'equipment',
        label: canRead ? 'Danh sách thiết bị' : 'Tạo thiết bị',
        icon: List,
        badge: canRead ? items.length : undefined,
      });
    }
    if (canConfig) {
      nextTabs.push({
        id: 'config',
        label: 'Cấu hình',
        icon: Settings2,
      });
    }
    return nextTabs;
  }, [canConfig, canRead, canViewEquipmentTab, items.length]);

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setBranchFilter('');
    setCategoryFilter('');
    setWarrantyOnly(false);
    setPage(1);
  };

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canAccessWorkspace) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  const renderCreateFormFields = (
    <form id="equipment-create-form" onSubmit={handleSubmit} className="space-y-4">
      <FormGrid cols={2}>
        <FormField label="Mã thiết bị" hint="QR chỉ cần chứa mã như TB0001">
          <input
            value={form.code}
            onChange={(event) =>
              setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))
            }
            className={uiInputClass}
            placeholder="TB0001"
          />
        </FormField>
        <FormField label="Trạng thái">
          <select
            value={form.status}
            onChange={(event) =>
              setForm((current) => ({ ...current, status: event.target.value as EquipmentStatus }))
            }
            className={uiSelectClass}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Tên thiết bị" required className="md:col-span-2">
          <input
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className={uiInputClass}
            placeholder="MacBook Pro 14"
          />
        </FormField>
        <FormField label="Model">
          <input
            value={form.model}
            onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Serial number">
          <input
            value={form.serialNumber}
            onChange={(event) =>
              setForm((current) => ({ ...current, serialNumber: event.target.value }))
            }
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Chi nhánh" required>
          <select
            value={form.branchId}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                branchId: event.target.value,
                locationPresetId: '',
              }))
            }
            className={uiSelectClass}
          >
            <option value="">Chọn chi nhánh</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Loại thiết bị">
          <select
            value={form.categoryId}
            onChange={(event) =>
              setForm((current) => ({ ...current, categoryId: event.target.value }))
            }
            className={uiSelectClass}
          >
            <option value="">Chọn loại</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="Vị trí">
          <select
            value={form.locationPresetId}
            onChange={(event) =>
              setForm((current) => ({ ...current, locationPresetId: event.target.value }))
            }
            className={uiSelectClass}
          >
            <option value="">Chọn preset vị trí</option>
            {locations
              .filter((location) => !form.branchId || location.branchId === form.branchId)
              .map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
          </select>
        </FormField>
        <FormField label="Người đang dùng">
          <input
            value={form.holderName}
            onChange={(event) =>
              setForm((current) => ({ ...current, holderName: event.target.value }))
            }
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Ngày mua">
          <input
            type="date"
            value={form.purchaseDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, purchaseDate: event.target.value }))
            }
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Ngày đưa vào dùng">
          <input
            type="date"
            value={form.inServiceDate}
            onChange={(event) =>
              setForm((current) => ({ ...current, inServiceDate: event.target.value }))
            }
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Ngày bảo hành đến">
          <input
            type="date"
            value={form.warrantyUntil}
            onChange={(event) =>
              setForm((current) => ({ ...current, warrantyUntil: event.target.value }))
            }
            className={uiInputClass}
          />
        </FormField>
        <FormField label="Giá trị">
          <input
            type="number"
            min="0"
            value={form.purchaseValue}
            onChange={(event) =>
              setForm((current) => ({ ...current, purchaseValue: event.target.value }))
            }
            className={uiInputClass}
            placeholder="0"
          />
        </FormField>
        <FormField label="Ảnh thiết bị" className="md:col-span-2">
          <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
            <input
              type="file"
              accept="image/*"
              onChange={handleUpload}
              className="text-foreground-secondary block text-xs"
            />
            <input
              value={form.imageUrl}
              onChange={(event) =>
                setForm((current) => ({ ...current, imageUrl: event.target.value }))
              }
              className={uiInputClass}
              placeholder="URL ảnh"
            />
          </div>
        </FormField>
        <FormField label="Ghi chú" className="md:col-span-2">
          <textarea
            value={form.note}
            onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
            rows={3}
            className={uiTextareaClass}
          />
        </FormField>
      </FormGrid>
    </form>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {pageTabs.length > 0 ? (
        <PageTabs
          tabs={pageTabs}
          activeTab={activeTab}
          onChange={(id) => setActiveTab(id as 'equipment' | 'config')}
          sticky={false}
        />
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {activeTab === 'equipment' ? (
          canRead ? (
            <DataListShell>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <SummaryCard label="Tổng thiết bị" value={String(items.length)} />
                <SummaryCard
                  label="Đang dùng"
                  value={String(items.filter((item) => item.status === 'IN_USE').length)}
                />
                <SummaryCard
                  label="Bảo trì"
                  value={String(items.filter((item) => item.status === 'MAINTENANCE').length)}
                />
                <SummaryCard
                  label="Có hạn bảo hành"
                  value={String(items.filter((item) => item.warrantyUntil).length)}
                />
              </div>

              <DataListToolbar
                searchValue={search}
                onSearchChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                searchPlaceholder="Tìm theo mã, tên, model..."
                showFilterToggle={true}
                showColumnToggle={true}
                filterSlot={
                  <>
                    {topFilterVisibility.status ? (
                      <select
                        value={status}
                        onChange={(event) => {
                          setStatus(event.target.value as EquipmentStatus | '');
                          setPage(1);
                        }}
                        className={toolbarSelectClass}
                      >
                        <option value="">Tất cả trạng thái</option>
                        {STATUS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {topFilterVisibility.branch ? (
                      <select
                        value={branchFilter}
                        onChange={(event) => {
                          setBranchFilter(event.target.value);
                          setForm((current) => ({
                            ...current,
                            branchId: current.branchId || event.target.value,
                          }));
                          setPage(1);
                        }}
                        className={toolbarSelectClass}
                      >
                        <option value="">Tất cả chi nhánh</option>
                        {branches.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {topFilterVisibility.category ? (
                      <select
                        value={categoryFilter}
                        onChange={(event) => {
                          setCategoryFilter(event.target.value);
                          setPage(1);
                        }}
                        className={toolbarSelectClass}
                      >
                        <option value="">Tất cả loại</option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </>
                }
                columnPanelContent={
                  <DataListColumnPanel
                    columns={COLUMN_OPTIONS}
                    columnOrder={columnOrder}
                    visibleColumns={visibleColumns}
                    sortInfo={columnSort}
                    sortableColumns={SORTABLE_COLUMNS}
                    draggingColumnId={draggingColumnId}
                    onToggle={(id) => dataListState.toggleColumn(id as DisplayColumnId)}
                    onReorder={(sourceId, targetId) =>
                      dataListState.reorderColumn(
                        sourceId as DisplayColumnId,
                        targetId as DisplayColumnId,
                      )
                    }
                    onToggleSort={(id) => dataListState.toggleColumnSort(id as DisplayColumnId)}
                    onDragStart={(id) => dataListState.setDraggingColumnId(id as DisplayColumnId)}
                    onDragEnd={() => dataListState.setDraggingColumnId(null)}
                  />
                }
                extraActions={
                  <div className="flex flex-wrap items-center gap-2">
                    {canScan ? (
                      <Link href="/equipment/scan" className={uiButtonSecondaryClass}>
                        <Camera size={15} />
                        Quét mã
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void equipmentsQuery.refetch()}
                      className={uiButtonSecondaryClass}
                    >
                      <RefreshCw size={15} />
                      Tải lại
                    </button>
                    {canCreate ? (
                      <button
                        type="button"
                        onClick={() => void handlePrepareCreate()}
                        className={uiButtonPrimaryClass}
                      >
                        <Plus size={15} />
                        Tạo thiết bị
                      </button>
                    ) : null}
                  </div>
                }
              />

              <DataListFilterPanel onClearAll={clearFilters}>
                <FilterField
                  label={
                    <>
                      <span>Trạng thái</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('status')}
                        className="text-foreground-muted hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded-md"
                      >
                        {topFilterVisibility.status ? <Pin size={12} /> : <PinOff size={12} />}
                      </button>
                    </>
                  }
                >
                  <select
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value as EquipmentStatus | '');
                      setPage(1);
                    }}
                    className={filterSelectClass}
                  >
                    <option value="">Tất cả trạng thái</option>
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </FilterField>

                <FilterField
                  label={
                    <>
                      <span>Chi nhánh</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('branch')}
                        className="text-foreground-muted hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded-md"
                      >
                        {topFilterVisibility.branch ? <Pin size={12} /> : <PinOff size={12} />}
                      </button>
                    </>
                  }
                >
                  <select
                    value={branchFilter}
                    onChange={(event) => {
                      setBranchFilter(event.target.value);
                      setPage(1);
                    }}
                    className={filterSelectClass}
                  >
                    <option value="">Tất cả chi nhánh</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </FilterField>

                <FilterField
                  label={
                    <>
                      <span>Loại thiết bị</span>
                      <button
                        type="button"
                        onClick={() => dataListState.toggleTopFilterVisibility('category')}
                        className="text-foreground-muted hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded-md"
                      >
                        {topFilterVisibility.category ? <Pin size={12} /> : <PinOff size={12} />}
                      </button>
                    </>
                  }
                >
                  <select
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value);
                      setPage(1);
                    }}
                    className={filterSelectClass}
                  >
                    <option value="">Tất cả loại</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </FilterField>

                <FilterField
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert size={13} className="text-amber-500" />
                      Bảo hành
                    </span>
                  }
                >
                  <label className="border-border bg-background-secondary text-foreground-base flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm">
                    <input
                      type="checkbox"
                      checked={warrantyOnly}
                      onChange={(event) => {
                        setWarrantyOnly(event.target.checked);
                        setPage(1);
                      }}
                    />
                    <span className="truncate">Sắp hết BH (30 ngày)</span>
                  </label>
                </FilterField>
              </DataListFilterPanel>

              <DataListTable
                columns={activeColumns}
                isLoading={equipmentsQuery.isLoading}
                isEmpty={!equipmentsQuery.isLoading && paginatedItems.length === 0}
                emptyText="Chưa có thiết bị phù hợp với bộ lọc."
                footer={
                  <DataListPagination
                    page={page}
                    totalPages={totalPages}
                    pageSize={pageSize}
                    total={total}
                    rangeStart={rangeStart}
                    rangeEnd={rangeEnd}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                    pageSizeOptions={[20, 50, 100]}
                    attachedToTable
                    totalItemText={
                      <span className="text-xs">
                        Tổng <strong className="text-foreground-base tabular-nums">{total}</strong>{' '}
                        thiết bị
                      </span>
                    }
                  />
                }
              >
                {paginatedItems.map((item) => (
                  <tr
                    key={item.id}
                    className="border-border/50 hover:bg-background-tertiary/60 h-9 cursor-pointer border-b text-[13px] transition-colors"
                    onClick={() => router.push(`/equipment/${item.code}`)}
                  >
                    <td className="w-10 px-3 py-1.5" onClick={(event) => event.stopPropagation()} />
                    {activeColumns.map(({ id: columnId }) => {
                      switch (columnId) {
                        case 'code':
                          return (
                            <td
                              key={columnId}
                              className="text-primary-600 dark:text-primary-400 w-28 px-3 py-1.5 font-mono font-semibold"
                            >
                              {item.code}
                            </td>
                          );
                        case 'name':
                          return (
                            <td key={columnId} className="min-w-[220px] px-3 py-1.5">
                              <div className="text-foreground-base truncate font-medium">
                                {item.name}
                              </div>
                              {item.model ? (
                                <div className="text-foreground-muted truncate text-[11.5px]">
                                  {item.model}
                                </div>
                              ) : null}
                            </td>
                          );
                        case 'category':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-secondary w-36 px-3 py-1.5"
                            >
                              {item.category?.name || '—'}
                            </td>
                          );
                        case 'branch':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-secondary w-36 px-3 py-1.5"
                            >
                              {item.branch?.name || '—'}
                            </td>
                          );
                        case 'location':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-secondary w-40 px-3 py-1.5"
                            >
                              {item.locationPreset?.name || '—'}
                            </td>
                          );
                        case 'holder':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-secondary w-36 px-3 py-1.5"
                            >
                              {item.holderName || '—'}
                            </td>
                          );
                        case 'warrantyUntil':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-secondary w-32 px-3 py-1.5 tabular-nums"
                            >
                              {formatDate(item.warrantyUntil)}
                            </td>
                          );
                        case 'purchaseValue':
                          return (
                            <td
                              key={columnId}
                              className="text-foreground-base w-32 px-3 py-1.5 text-right font-medium tabular-nums"
                            >
                              {formatCurrency(item.purchaseValue)}
                            </td>
                          );
                        case 'status':
                          return (
                            <td key={columnId} className="w-32 px-3 py-1.5">
                              <span
                                className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium ${statusBadgeClass(item.status)}`}
                              >
                                {STATUS_OPTIONS.find((option) => option.value === item.status)
                                  ?.label || item.status}
                              </span>
                            </td>
                          );
                        case 'actions':
                          return (
                            <td
                              key={columnId}
                              className="w-32 px-3 py-1.5 text-right"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Link
                                  href={`/equipment/${item.code}`}
                                  className="border-border bg-background-secondary text-foreground-base hover:bg-background-tertiary inline-flex h-7 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors"
                                >
                                  Chi tiết
                                </Link>
                                {canArchive ? (
                                  <button
                                    type="button"
                                    aria-label={`Lưu trữ ${item.code}`}
                                    onClick={async () => {
                                      if (!(await confirmDialog(`Lưu trữ thiết bị ${item.code}?`)))
                                        return;
                                      archiveMutation.mutate(item.id);
                                    }}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-500/30 text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                                  >
                                    <Archive size={13} />
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          );
                      }
                    })}
                  </tr>
                ))}
              </DataListTable>
            </DataListShell>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <FormWorkspace>
                <FormSection
                  title="Tạo thiết bị mới"
                  description="Tài khoản hiện tại không có quyền xem danh sách, nhưng có thể tạo mới từ mã QR hoặc mã tuần tự."
                  actions={
                    canScan ? (
                      <Link href="/equipment/scan" className={uiButtonSecondaryClass}>
                        <Camera size={15} />
                        Quét mã
                      </Link>
                    ) : null
                  }
                >
                  {canCreate ? (
                    <div className="space-y-4">
                      {renderCreateFormFields}
                      <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-3">
                        <button
                          type="button"
                          onClick={() => setForm(getEmptyForm(branchFilter))}
                          className={uiButtonSecondaryClass}
                        >
                          Làm mới form
                        </button>
                        <button
                          type="submit"
                          form="equipment-create-form"
                          disabled={createMutation.isPending}
                          className={uiButtonPrimaryClass}
                        >
                          {createMutation.isPending ? 'Đang lưu...' : 'Lưu thiết bị'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-foreground-muted text-sm">
                      Tài khoản hiện tại chỉ có quyền cấu hình thiết bị.
                    </p>
                  )}
                </FormSection>
              </FormWorkspace>
            </div>
          )
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <FormWorkspace>
              <FormGrid cols={2}>
                <FormSection
                  title="Loại thiết bị"
                  description="Danh mục dùng chung cho toàn hệ thống."
                >
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!categoryForm.name.trim()) {
                        toast.error('Tên loại thiết bị là bắt buộc');
                        return;
                      }
                      createCategoryMutation.mutate();
                    }}
                    className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                  >
                    <input
                      value={categoryForm.name}
                      onChange={(event) =>
                        setCategoryForm((current) => ({ ...current, name: event.target.value }))
                      }
                      placeholder="Ví dụ: Laptop"
                      className={uiInputClass}
                    />
                    <input
                      value={categoryForm.description}
                      onChange={(event) =>
                        setCategoryForm((current) => ({
                          ...current,
                          description: event.target.value,
                        }))
                      }
                      placeholder="Mô tả"
                      className={uiInputClass}
                    />
                    <button
                      type="submit"
                      disabled={createCategoryMutation.isPending}
                      className={uiButtonPrimaryClass}
                    >
                      Thêm
                    </button>
                  </form>

                  <div className="mt-4 space-y-2">
                    {categories.length === 0 ? (
                      <p className="text-foreground-muted text-sm">Chưa có loại thiết bị.</p>
                    ) : (
                      categories.map((category) => (
                        <ConfigRow
                          key={category.id}
                          title={category.name}
                          subtitle={category.description || 'Không có mô tả'}
                        />
                      ))
                    )}
                  </div>
                </FormSection>

                <FormSection
                  title="Preset vị trí theo chi nhánh"
                  description="Danh sách này dùng để chọn nhanh vị trí thiết bị."
                >
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!locationForm.branchId || !locationForm.name.trim()) {
                        toast.error('Chi nhánh và tên vị trí là bắt buộc');
                        return;
                      }
                      createLocationMutation.mutate();
                    }}
                    className="space-y-2.5"
                  >
                    <select
                      value={locationForm.branchId}
                      onChange={(event) =>
                        setLocationForm((current) => ({ ...current, branchId: event.target.value }))
                      }
                      className={uiSelectClass}
                    >
                      <option value="">Chọn chi nhánh</option>
                      {branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                    <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                      <input
                        value={locationForm.name}
                        onChange={(event) =>
                          setLocationForm((current) => ({ ...current, name: event.target.value }))
                        }
                        placeholder="Ví dụ: Quầy thu ngân"
                        className={uiInputClass}
                      />
                      <input
                        value={locationForm.description}
                        onChange={(event) =>
                          setLocationForm((current) => ({
                            ...current,
                            description: event.target.value,
                          }))
                        }
                        placeholder="Mô tả"
                        className={uiInputClass}
                      />
                      <button
                        type="submit"
                        disabled={createLocationMutation.isPending}
                        className={uiButtonPrimaryClass}
                      >
                        Thêm preset
                      </button>
                    </div>
                  </form>

                  <div className="mt-4 space-y-2">
                    {locations.length === 0 ? (
                      <p className="text-foreground-muted text-sm">Chưa có preset vị trí.</p>
                    ) : (
                      locations.map((location) => (
                        <ConfigRow
                          key={location.id}
                          title={location.name}
                          subtitle={`${location.branch?.name || 'Không rõ chi nhánh'}${location.description ? ` · ${location.description}` : ''}`}
                        />
                      ))
                    )}
                  </div>
                </FormSection>
              </FormGrid>
            </FormWorkspace>
          </div>
        )}
      </div>

      {canCreate && canRead ? (
        <AppDialog
          open={isCreateOpen}
          onOpenChange={setIsCreateOpen}
          title="Tạo thiết bị mới"
          description="QR chỉ cần chứa mã như TB0001."
          maxWidth="2xl"
          footer={
            <>
              <button
                type="button"
                onClick={() => setForm(getEmptyForm(branchFilter))}
                className={uiButtonSecondaryClass}
              >
                Làm mới form
              </button>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className={uiButtonSecondaryClass}
              >
                Đóng
              </button>
              <button
                type="submit"
                form="equipment-create-form"
                disabled={createMutation.isPending}
                className={uiButtonPrimaryClass}
              >
                {createMutation.isPending ? 'Đang lưu...' : 'Lưu thiết bị'}
              </button>
            </>
          }
        >
          {renderCreateFormFields}
        </AppDialog>
      ) : null}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-background-secondary shadow-xs min-w-0 rounded-xl border px-3.5 py-2.5">
      <div className="text-foreground-muted truncate text-[11px] font-semibold uppercase tracking-wider">
        {label}
      </div>
      <div className="text-foreground-base mt-1 text-lg font-bold tabular-nums">{value}</div>
    </div>
  );
}

function ConfigRow({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="border-border bg-background-tertiary/50 rounded-lg border px-3.5 py-2.5">
      <div className="text-foreground-base text-[13.5px] font-semibold">{title}</div>
      <div className="text-foreground-muted mt-0.5 text-xs">{subtitle}</div>
    </div>
  );
}
