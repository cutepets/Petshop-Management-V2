'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, PawPrint, RefreshCw, Trash2, User } from 'lucide-react';
import { useDataListCore, useDataListSelection } from '@petshop/ui/data-list';
import { loadTempsFromDB, TemperEntry, getTemperStyle } from './pet-settings-modal';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { petApi } from '@/lib/api/pet.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import { CrmImportExportDropdown } from '@/components/crm/CrmImportExportDropdown';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  ColumnConfigButton,
  DataListPage,
  DenseBulkBar,
  DenseDataTable,
  DenseStickyCheckboxCell,
  DenseStickyLeftCell,
  DenseStickyRightCell,
  EmptyState,
  ErrorState,
  FilterBar,
  StickyTableFooter,
  getDenseRowClass,
  getPriorityCellClass,
  toolbarIconButtonClass,
  type DenseColumnDef,
} from '@/components/ui/dense-data-table';
import { cn } from '@/lib/utils';

const UnifiedPetProfile = dynamic(
  () => import('@/components/pet/UnifiedPetProfile').then((mod) => mod.UnifiedPetProfile),
  { ssr: false },
);

type SpeciesFilter = '' | 'Chó' | 'Mèo' | 'Chim' | 'Khác';
type DisplayColumnId =
  | 'petCode'
  | 'avatar'
  | 'pet'
  | 'identification'
  | 'breed'
  | 'color'
  | 'owner'
  | 'weight'
  | 'age'
  | 'dob'
  | 'allergies'
  | 'status';
type PinFilterId = 'species';

const SPECIES_TABS: PageTabItem[] = [
  { id: '', label: 'Tất cả' },
  { id: 'Chó', label: 'Chó' },
  { id: 'Mèo', label: 'Mèo' },
  { id: 'Khác', label: 'Khác' },
];

const INITIAL_VISIBLE_COLUMNS: DisplayColumnId[] = [
  'petCode',
  'avatar',
  'pet',
  'identification',
  'breed',
  'owner',
  'weight',
  'age',
  'dob',
];

const COLUMN_OPTIONS: Array<DenseColumnDef<DisplayColumnId>> = [
  {
    id: 'petCode',
    label: 'Mã PET',
    width: 'w-[106px]',
    minWidth: 'min-w-[102px]',
    priority: 1,
    sticky: 'left',
  },
  { id: 'avatar', label: 'Ảnh', width: 'w-[52px]', align: 'center', priority: 2 },
  { id: 'pet', label: 'Thú cưng', minWidth: 'min-w-[160px]', priority: 1 },
  { id: 'identification', label: 'Nhận dạng', minWidth: 'min-w-[140px]', priority: 3 },
  { id: 'breed', label: 'Giống', minWidth: 'min-w-[130px]', priority: 2 },
  { id: 'color', label: 'Màu', minWidth: 'min-w-[90px]', priority: 4 },
  { id: 'owner', label: 'Chủ sở hữu', minWidth: 'min-w-[165px]', priority: 1 },
  { id: 'weight', label: 'Cân nặng', width: 'w-[92px]', align: 'right', priority: 2 },
  { id: 'age', label: 'Tuổi', width: 'w-[104px]', priority: 3 },
  { id: 'dob', label: 'Ngày sinh', width: 'w-[104px]', priority: 4 },
  { id: 'allergies', label: 'Dị ứng', minWidth: 'min-w-[130px]', priority: 4 },
  { id: 'status', label: 'Trạng thái', width: 'w-[104px]', align: 'center', priority: 3 },
];

const LOCKED_COLUMNS = new Set<DisplayColumnId>(['petCode']);

const fmt = (d?: string | null) =>
  d
    ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null;

const getAgeLabel = (dateOfBirth?: string | null) => {
  if (!dateOfBirth) return null;

  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();

  if (now.getDate() < dob.getDate()) months -= 1;

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years > 0) {
    return months > 0 ? `${years} tuổi ${months} tháng` : `${years} tuổi`;
  }

  if (months > 0) return `${months} tháng`;

  const msPerDay = 1000 * 60 * 60 * 24;
  const days = Math.max(0, Math.floor((now.getTime() - dob.getTime()) / msPerDay));
  return `${days} ngày`;
};

function getEmoji(s?: string) {
  if (s === 'Chó') return '🐕';
  if (s === 'Mèo') return '🐱';
  return '🐾';
}

function getPetIdFromLocation() {
  if (typeof window === 'undefined') return null;

  const params = new URLSearchParams(window.location.search);
  const queryPetId = params.get('petId');
  if (queryPetId) return queryPetId;

  const legacyMatch = window.location.pathname.match(/^\/pet\/([^/?#]+)/);
  return legacyMatch ? decodeURIComponent(legacyMatch[1]) : null;
}

export function PetList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [viewingPetCode, setViewingPetCode] = useState<string | null>(() => getPetIdFromLocation());

  const { hasPermission, isLoading: isAuthLoading, isSuperAdmin } = useAuthorization();
  const canReadPets = hasPermission('pet.read');
  const canDeletePet = hasPermission('pet.delete');
  const canImportCrm =
    hasPermission('customer.create') ||
    hasPermission('customer.update') ||
    hasPermission('pet.create') ||
    hasPermission('pet.update');

  const [q, setQ] = useState('');
  const [species, setSpecies] = useState<SpeciesFilter>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    setPage(1);
  }, [q, species]);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((c) => c.id),
    initialVisibleColumns: INITIAL_VISIBLE_COLUMNS,
    initialTopFilterVisibility: { species: true },
    storageKey: 'pet-list-columns-v4',
  });

  const { columnSort, orderedVisibleColumns, visibleColumns, columnOrder } = dataListState;

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadPets) router.replace('/dashboard');
  }, [canReadPets, isAuthLoading, router]);

  useEffect(() => {
    const syncPetFromUrl = () => setViewingPetCode(getPetIdFromLocation());

    syncPetFromUrl();
    window.addEventListener('popstate', syncPetFromUrl);
    return () => window.removeEventListener('popstate', syncPetFromUrl);
  }, []);

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['pets', q, species, page, pageSize],
    queryFn: () => petApi.getPets({ q, species, page, limit: pageSize }),
  });

  const { data: temperConfig = [] } = useQuery<TemperEntry[]>({
    queryKey: ['pet-settings', 'tempers'],
    queryFn: loadTempsFromDB,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const rawPets = useMemo(() => data?.data ?? [], [data?.data]);
  const meta = data?.meta;

  const sortedPets = useMemo(() => {
    if (!columnSort.columnId || !columnSort.direction) return rawPets;

    const dir = columnSort.direction === 'asc' ? 1 : -1;
    return [...rawPets].sort((a: any, b: any) => {
      let cmp = 0;
      switch (columnSort.columnId) {
        case 'pet':
          cmp = (a.name || '').localeCompare(b.name || '', 'vi');
          break;
        case 'owner':
          cmp = (a.customer?.fullName || '').localeCompare(b.customer?.fullName || '', 'vi');
          break;
        case 'petCode':
          cmp = (a.petCode || '').localeCompare(b.petCode || '', 'vi');
          break;
        default:
          cmp = 0;
      }
      return cmp * dir;
    });
  }, [rawPets, columnSort]);

  const total = meta?.total ?? 0;
  const totalPages = Math.max(1, meta?.totalPages ?? 1);
  const visibleRangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const visibleRangeEnd = total === 0 ? 0 : Math.min(total, (page - 1) * pageSize + rawPets.length);

  const visiblePetRowIds = useMemo(() => sortedPets.map((p: any) => `pet:${p.id}`), [sortedPets]);

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visiblePetRowIds);

  const selectedPetIds = useMemo(() => {
    return Array.from(selectedRowIds)
      .filter((id) => id.startsWith('pet:'))
      .map((id) => id.replace('pet:', ''));
  }, [selectedRowIds]);

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => petApi.bulkDeletePets(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} thú cưng`);
      if (result.blocked.length > 0) toast.error(`${result.blocked.length} thú cưng không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['pets'] });
      clearSelection();
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message || 'Không thể xóa một hoặc nhiều thú cưng đã chọn',
      );
    },
  });

  const hasActiveFilters = Boolean(q.trim() || species);

  const clearFilters = () => {
    setSpecies('');
    setQ('');
    setPage(1);
  };

  const handleResetColumns = () => {
    try {
      window.localStorage.removeItem('pet-list-columns-v4');
    } catch {
      // ignore storage errors
    }
    const defaultVisible = new Set<DisplayColumnId>(INITIAL_VISIBLE_COLUMNS);
    COLUMN_OPTIONS.forEach((col) => {
      const shouldShow = defaultVisible.has(col.id);
      if (visibleColumns.has(col.id) !== shouldShow) {
        dataListState.toggleColumn(col.id);
      }
    });
  };

  const openPetDetail = (petKey: string) => {
    router.push(`/pets?petId=${encodeURIComponent(petKey)}`);
    setViewingPetCode(petKey);
    void queryClient.prefetchQuery({
      queryKey: ['pet', petKey],
      queryFn: () => petApi.getPet(petKey),
      staleTime: 30 * 1000,
    });
  };

  const activeColumns = useMemo(() => {
    const colMap = new Map(COLUMN_OPTIONS.map((c) => [c.id, c]));
    const list: DenseColumnDef<DisplayColumnId>[] = [];
    const codeCol = colMap.get('petCode');
    if (codeCol) list.push(codeCol);
    for (const id of orderedVisibleColumns) {
      if (id === 'petCode') continue;
      const col = colMap.get(id);
      if (col) list.push(col);
    }
    return list;
  }, [orderedVisibleColumns]);

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center gap-3 text-sm">
        <div className="border-border border-t-primary-500 h-5 w-5 animate-spin rounded-full border-2" />
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadPets) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  const renderCellContent = (p: any, colId: DisplayColumnId) => {
    switch (colId) {
      case 'avatar':
        return (
          <div className="border-border bg-background-tertiary mx-auto flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border text-sm">
            {p.avatar ? (
              <Image
                src={
                  String(p.avatar).startsWith('http')
                    ? p.avatar
                    : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}${p.avatar}`
                }
                alt={p.name || 'Pet'}
                className="h-full w-full object-cover"
                width={56}
                height={56}
                unoptimized
              />
            ) : (
              <span>{getEmoji(p.species)}</span>
            )}
          </div>
        );
      case 'pet': {
        const tCfg = temperConfig.find((tc) => tc.name === p.temperament);
        const cInfo = tCfg ? getTemperStyle(tCfg.color) : null;
        return (
          <div className="text-foreground-base flex items-center gap-1.5 text-[13px] font-semibold">
            <span className="group-hover:text-primary-600 dark:group-hover:text-primary-400 truncate">
              {p.name}
            </span>
            {p.gender === 'MALE' ? (
              <span className="text-[11px] text-sky-600 dark:text-sky-400">♂</span>
            ) : null}
            {p.gender === 'FEMALE' ? <span className="text-[11px] text-pink-500">♀</span> : null}
            {p.temperament ? (
              <span
                className={cn(
                  'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                  cInfo
                    ? `${cInfo.bg} ${cInfo.text} ${cInfo.border}`
                    : 'border-border bg-background-tertiary text-foreground-muted',
                )}
                title={p.temperament}
              >
                {p.temperament}
              </span>
            ) : null}
          </div>
        );
      }
      case 'identification':
        return (
          <span className="text-foreground-secondary block max-w-[160px] truncate text-[12.5px]">
            {p.identification || '—'}
          </span>
        );
      case 'breed':
        return (
          <span className="text-foreground-secondary text-[12.5px] font-medium">
            {p.species}
            {p.breed ? ` · ${p.breed}` : ''}
          </span>
        );
      case 'color':
        return <span className="text-foreground-muted text-[12.5px]">{p.color || '—'}</span>;
      case 'owner':
        return (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="text-foreground-base truncate text-[12.5px] font-medium">
              {p.customer?.fullName || '—'}
            </span>
            {p.customer?.phone ? (
              <span className="text-foreground-muted shrink-0 text-[11.5px] tabular-nums">
                ({p.customer.phone})
              </span>
            ) : null}
          </div>
        );
      case 'weight':
        return (
          <span className="text-foreground-base text-[12.5px] font-semibold tabular-nums">
            {p.weight ? `${p.weight} kg` : '—'}
          </span>
        );
      case 'age':
        return (
          <span className="text-foreground-secondary text-[12.5px]">
            {getAgeLabel(p.dateOfBirth) || '—'}
          </span>
        );
      case 'dob':
        return (
          <span className="text-foreground-muted text-[12px] tabular-nums">
            {p.dateOfBirth ? fmt(p.dateOfBirth) : '—'}
          </span>
        );
      case 'allergies':
        return p.allergies ? (
          <span
            className="block max-w-[160px] truncate text-[12px] font-medium text-rose-600 dark:text-rose-400"
            title={p.allergies}
          >
            {p.allergies}
          </span>
        ) : (
          <span className="text-foreground-muted text-[12px]">—</span>
        );
      case 'status':
        return p.isActive !== false ? (
          <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            Hoạt động
          </span>
        ) : (
          <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            Ngừng HĐ
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <DataListPage
        tabs={
          <PageTabs
            fluid
            sticky={false}
            tabs={SPECIES_TABS.map((t) => (t.id === species ? { ...t, badge: total } : t))}
            activeTab={species}
            onChange={(nextSpecies) => {
              setSpecies(nextSpecies as SpeciesFilter);
              setPage(1);
              clearSelection();
            }}
            rightSlot={
              <Link
                href="/customers"
                className="border-input-border bg-background-base text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors"
              >
                <User size={12} />
                Danh sách khách hàng
              </Link>
            }
          />
        }
        toolbar={
          <FilterBar
            searchValue={q}
            onSearchChange={(v) => {
              setQ(v);
              setPage(1);
            }}
            searchPlaceholder="Tìm tên, mã PET, SĐT chủ..."
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            actions={
              <>
                <button
                  type="button"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className={toolbarIconButtonClass}
                  title="Làm mới danh sách"
                >
                  <RefreshCw size={14} className={cn(isFetching && 'animate-spin')} />
                  <span className="hidden lg:inline">Làm mới</span>
                </button>

                <ColumnConfigButton
                  columns={COLUMN_OPTIONS}
                  columnOrder={columnOrder}
                  visibleColumns={visibleColumns}
                  lockedColumnIds={LOCKED_COLUMNS}
                  onToggle={(id) => dataListState.toggleColumn(id)}
                  onReorder={(src, tgt) => dataListState.reorderColumn(src, tgt)}
                  onReset={handleResetColumns}
                />

                <CrmImportExportDropdown
                  canImport={canImportCrm}
                  onImported={() => {
                    queryClient.invalidateQueries({ queryKey: ['customers'] });
                    queryClient.invalidateQueries({ queryKey: ['pets'] });
                  }}
                />
              </>
            }
          />
        }
        bulkBar={
          canDeletePet && isSuperAdmin() ? (
            <DenseBulkBar selectedCount={selectedPetIds.length} onClear={clearSelection}>
              <button
                type="button"
                disabled={bulkDeleteMutation.isPending}
                onClick={async () => {
                  if (await confirmDialog(`Xóa ${selectedPetIds.length} thú cưng đã chọn?`)) {
                    bulkDeleteMutation.mutate(selectedPetIds);
                  }
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 text-[12px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400"
              >
                <Trash2 size={12} />
                Xóa ({selectedPetIds.length})
              </button>
            </DenseBulkBar>
          ) : null
        }
      >
        <DenseDataTable
          columns={activeColumns}
          selectable
          allSelected={allVisibleSelected}
          onSelectAll={toggleSelectAllVisible}
          hasActionsColumn
          actionsLabel="Thao tác"
          actionsWidth="w-[78px]"
          isLoading={isLoading}
          isError={isError}
          isEmpty={!isLoading && !isError && sortedPets.length === 0}
          errorState={<ErrorState onRetry={() => refetch()} />}
          emptyState={
            <EmptyState
              icon={<PawPrint size={18} strokeWidth={1.75} />}
              title={hasActiveFilters ? 'Không tìm thấy thú cưng phù hợp' : 'Chưa có thú cưng nào'}
              description={
                hasActiveFilters
                  ? 'Thử thay đổi từ khóa hoặc chọn loài khác.'
                  : 'Thêm thú cưng từ trang chi tiết khách hàng hoặc trực tiếp trên đơn hàng.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" onClick={clearFilters} className={toolbarIconButtonClass}>
                    Xóa bộ lọc
                  </button>
                ) : (
                  <Link href="/customers" className={toolbarIconButtonClass}>
                    Mở danh sách khách hàng
                  </Link>
                )
              }
            />
          }
          footer={
            <StickyTableFooter
              page={page}
              totalPages={totalPages}
              pageSize={pageSize}
              total={total}
              rangeStart={visibleRangeStart}
              rangeEnd={visibleRangeEnd}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                clearSelection();
              }}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
                clearSelection();
              }}
              pageSizeOptions={[20, 50, 100]}
              summarySlot={
                <>
                  <span>
                    Tổng{' '}
                    <strong className="text-foreground-base font-semibold tabular-nums">
                      {total}
                    </strong>{' '}
                    thú cưng
                  </span>
                  {q ? (
                    <span className="text-foreground-muted hidden sm:inline">
                      · tìm kiếm &quot;{q}&quot;
                    </span>
                  ) : null}
                </>
              }
            />
          }
        >
          {sortedPets.map((p: any) => {
            const rowId = `pet:${p.id}`;
            const isSelected = selectedRowIds.has(rowId);
            const petKey = p.petCode || p.id;

            return (
              <tr
                key={p.id}
                onClick={() => openPetDetail(petKey)}
                className={getDenseRowClass(isSelected, true)}
              >
                <DenseStickyCheckboxCell
                  checked={isSelected}
                  selected={isSelected}
                  onCheckedChange={(_checked, shiftKey) => toggleRowSelection(rowId, shiftKey)}
                />

                {activeColumns.map((col) => {
                  if (col.id === 'petCode') {
                    return (
                      <DenseStickyLeftCell
                        key={col.id}
                        selected={isSelected}
                        className={cn('whitespace-nowrap', col.width, col.minWidth)}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPetDetail(petKey);
                          }}
                          className="text-primary-700 dark:text-primary-400 font-mono text-[12.5px] font-bold hover:underline"
                        >
                          {p.petCode || '—'}
                        </button>
                      </DenseStickyLeftCell>
                    );
                  }

                  const alignClass =
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';

                  return (
                    <td
                      key={col.id}
                      className={cn(
                        'border-border/60 whitespace-nowrap border-b border-r px-2.5 py-1 last:border-r-0',
                        alignClass,
                        getPriorityCellClass(col.priority),
                        col.width,
                        col.minWidth,
                      )}
                    >
                      {renderCellContent(p, col.id)}
                    </td>
                  );
                })}

                <DenseStickyRightCell selected={isSelected} className="w-[78px]">
                  <div className="flex items-center justify-center gap-1">
                    <button
                      type="button"
                      title="Xem hồ sơ thú cưng"
                      aria-label={`Xem hồ sơ ${p.name}`}
                      onClick={() => openPetDetail(petKey)}
                      className="text-foreground-muted hover:bg-background-tertiary hover:text-primary-600 inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                    >
                      <ExternalLink size={13} />
                    </button>
                    {p.customer?.id ? (
                      <Link
                        href={`/customers/${p.customer.id}`}
                        title="Xem chủ sở hữu"
                        aria-label={`Xem chủ sở hữu ${p.customer.fullName || ''}`}
                        className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base inline-flex h-6 w-6 items-center justify-center rounded transition-colors"
                      >
                        <User size={13} />
                      </Link>
                    ) : null}
                  </div>
                </DenseStickyRightCell>
              </tr>
            );
          })}
        </DenseDataTable>
      </DataListPage>

      {viewingPetCode ? (
        <UnifiedPetProfile
          petId={viewingPetCode}
          isOpen={true}
          hideSuggestions={true}
          onClose={() => {
            router.push('/pets');
            setViewingPetCode(null);
          }}
        />
      ) : null}
    </>
  );
}
