'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  LayoutGrid,
  List,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Tag,
  Trash2,
  UserRound,
} from 'lucide-react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import {
  DataListBulkBar,
  DataListFilterPanel,
  DataListPagination,
  DataListShell,
  DataListTable,
  DataListToolbar,
  DataListColumnPanel,
  TableCheckbox,
  filterInputClass,
  filterSelectClass,
  toolbarSelectClass,
  useDataListSelection,
  useDataListCore,
} from '@petshop/ui/data-list';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useAuthStore } from '@/stores/auth.store';
import { groomingApi, type GroomingSession, type GroomingStatus } from '@/lib/api/grooming.api';
import { staffApi } from '@/lib/api/staff.api';
import { cn } from '@/lib/utils';
import { shouldShowGroomingKanbanColumn } from './grooming-board.utils';
import {
  formatGroomingDateTime,
  formatGroomingMoney,
  GroomingStatusBadge,
  GROOMING_STATUS_META,
  GROOMING_STATUS_ORDER,
} from './grooming-status';

const ServicePricingWorkspace = dynamic(
  () =>
    import('@/components/service-pricing/ServicePricingWorkspace').then((mod) => ({
      default: mod.ServicePricingWorkspace,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="text-foreground-muted p-4 text-sm">Đang tải bảng giá SPA...</div>
    ),
  },
);

const GroomingSessionDialog = dynamic(
  () => import('./grooming-session-dialog').then((mod) => ({ default: mod.GroomingSessionDialog })),
  { ssr: false },
);

const CancelNotesModal = dynamic(
  () => import('./cancel-notes-modal').then((mod) => ({ default: mod.CancelNotesModal })),
  { ssr: false },
);

type ViewMode = 'kanban' | 'list' | 'pricing';

const GROOMING_WORKSPACE_TABS: PageTabItem[] = [
  { id: 'kanban', label: 'Sơ đồ', icon: LayoutGrid },
  { id: 'list', label: 'Danh sách', icon: List },
  { id: 'pricing', label: 'Bảng giá SPA', icon: Tag },
];

const TABLE_COLUMNS = [
  { id: 'session', label: 'Mã SPA', width: 'w-24' },
  { id: 'pet', label: 'Thú cưng', minWidth: 'min-w-[180px]' },
  { id: 'customer', label: 'Khách hàng', minWidth: 'min-w-[170px]' },
  { id: 'staff', label: 'Nhân viên', minWidth: 'min-w-[150px]' },
  { id: 'branch', label: 'Chi nhánh', width: 'whitespace-nowrap' },
  { id: 'status', label: 'Trạng thái', width: 'w-32' },
  { id: 'start', label: 'Bắt đầu', width: 'w-32' },
  { id: 'price', label: 'Giá', width: 'w-28', align: 'right' as const },
  { id: 'created', label: 'Tạo lúc', width: 'w-[140px]' },
] as const;

type DisplayColumnId = (typeof TABLE_COLUMNS)[number]['id'];

function getDateKey(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}

function getSearchText(session: GroomingSession) {
  return [
    session.sessionCode,
    session.petName,
    session.pet?.breed,
    session.pet?.species,
    session.pet?.customer?.fullName,
    session.pet?.customer?.phone,
    session.staff?.fullName,
    session.id,
    session.orderId,
    session.serviceId,
    session.notes,
    session.branch?.name,
    session.branch?.code,
    session.packageCode,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function KanbanCard({
  session,
  onOpen,
  canDrag,
}: {
  session: GroomingSession;
  onOpen: (session: GroomingSession) => void;
  canDrag?: boolean;
}) {
  const { hasAnyPermission } = useAuthorization();
  const isCancelled = session.status === 'CANCELLED';
  const canInteract =
    (canDrag ??
      hasAnyPermission([
        'grooming.update',
        'grooming.start',
        'grooming.complete',
        'grooming.cancel',
      ])) &&
    !isCancelled;

  const petInitial = (session.petName || 'P').charAt(0).toUpperCase();

  const breedLine = [
    session.pet?.breed || session.pet?.species || null,
    session.weightAtBooking != null
      ? `${session.weightAtBooking}kg`
      : session.weightBand?.label || null,
  ]
    .filter(Boolean)
    .join(' · ');

  const allStaff = session.assignedStaff?.length
    ? session.assignedStaff.map((s) => s.fullName)
    : session.staff
      ? [session.staff.fullName]
      : [];

  const snap = session.pricingSnapshot as Record<string, any> | null | undefined;
  const mainServiceName =
    snap?.mainService?.name || (session.packageCode ? `Gói ${session.packageCode}` : null);
  const extraNames =
    session.extraServices?.map((e) => e.name).join(', ') ||
    (snap?.extraServices as any[] | undefined)?.map((e: any) => e.name).join(', ') ||
    '';

  const timeLabel = session.startTime
    ? new Date(session.startTime).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date(session.createdAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });

  const isCalled = (session.contactStatus ?? 'UNCALLED') === 'CALLED';
  const showContact = session.status === 'COMPLETED' || session.status === 'RETURNED';

  return (
    <button
      type="button"
      draggable={canInteract}
      onDragStart={(event) => {
        if (canInteract) event.dataTransfer.setData('sessionId', session.id);
      }}
      onClick={() => onOpen(session)}
      className={cn(
        'bg-background-base w-[296px] shrink-0 rounded-[24px] border p-4 text-left transition-all',
        canInteract
          ? 'border-border hover:border-primary-500/35 cursor-grab hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.99] active:cursor-grabbing'
          : isCancelled
            ? 'cursor-default border-rose-500/20 opacity-70'
            : 'border-border hover:border-primary-500/35 cursor-pointer hover:-translate-y-0.5 hover:shadow-lg',
      )}
    >
      {/* Top block: Avatar left + 2 rows right */}
      <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-3">
        {/* Avatar spans 2 rows */}
        <div className="row-span-2 flex h-11 w-11 shrink-0 items-start justify-center pt-0.5">
          <div className="border-primary-500/15 bg-primary-500/10 text-primary-500 flex h-11 w-11 items-center justify-center rounded-2xl border text-base font-black">
            {petInitial}
          </div>
        </div>

        {/* Row 1: Tên | Giống ? Cân - Tính cách */}
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="text-foreground text-[15px] font-bold leading-tight">
            {session.petName}
          </span>
          {breedLine ? <span className="text-foreground-muted text-xs">{breedLine}</span> : null}
        </div>

        {/* Row 2: Mã phiếu nổi bật + Giờ - Tổng tiền */}
        <div className="flex items-center gap-2">
          <span className="bg-primary-500/10 text-primary-500 rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-bold">
            {session.sessionCode || `#${session.id.slice(-6).toUpperCase()}`}
          </span>
          <span className="text-foreground-muted text-[11px]">{timeLabel}</span>
          <span className="text-primary-500 ml-auto text-[15px] font-black">
            {formatGroomingMoney(session.price)}
          </span>
        </div>
      </div>

      {/* Dịch vụ nổi bật */}
      {mainServiceName || extraNames ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {mainServiceName ? (
            <span className="bg-background-secondary text-foreground rounded-lg px-2 py-1 text-[12px] font-semibold">
              {mainServiceName}
            </span>
          ) : null}
          {extraNames ? (
            <span className="bg-background-secondary/70 text-foreground-muted rounded-lg px-2 py-1 text-[12px]">
              {extraNames}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="bg-border/50 my-2.5 h-px" />

      {/* KH + SĐT + badge liên hệ */}
      <div className="flex items-center gap-1.5 text-[13px]">
        <span className="text-foreground-muted shrink-0">KH:</span>
        <span className="text-foreground min-w-0 flex-1 truncate font-medium">
          {session.pet?.customer?.fullName || 'Khách lẻ'}
        </span>
        {session.pet?.customer?.phone ? (
          <span className="text-foreground-muted shrink-0 text-[12px]">
            {session.pet.customer.phone}
          </span>
        ) : null}
        {showContact ? (
          <span
            className={`ml-0.5 shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-tight ${
              isCalled ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
            }`}
          >
            {isCalled ? 'Đã gọi' : 'Chưa gọi'}
          </span>
        ) : null}
      </div>

      {/* NV */}
      {allStaff.length > 0 ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-[13px]">
          <span className="text-foreground-muted shrink-0">NV:</span>
          <span className="text-foreground min-w-0 flex-1 truncate font-medium">
            {allStaff.join(', ')}
          </span>
        </div>
      ) : null}
    </button>
  );
}

function KanbanCardCancelled({
  session,
  onOpen,
}: {
  session: GroomingSession;
  onOpen: (session: GroomingSession) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(session)}
      className="bg-rose-500/3 hover:bg-rose-500/6 w-full cursor-pointer rounded-2xl border border-rose-500/15 p-3 text-left transition-all hover:border-rose-500/30"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-sm font-black uppercase text-rose-500">
          {session.petName?.charAt(0) || 'P'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-foreground truncate text-sm font-bold">{session.petName}</p>
          <p className="text-foreground-muted truncate font-mono text-xs">
            {session.sessionCode || session.id.slice(-6).toUpperCase()}
          </p>
        </div>
      </div>
    </button>
  );
}

export function GroomingBoard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const {
    hasPermission,
    hasAnyPermission,
    isLoading: isAuthLoading,
    isSuperAdmin,
    allowedBranches,
  } = useAuthorization();
  const activeBranchId = useAuthStore((s) => s.activeBranchId);
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<GroomingStatus | ''>('');
  const [staffFilter, setStaffFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [contactFilter, setContactFilter] = useState<'CALLED' | 'UNCALLED' | ''>('');
  const [packageFilter, setPackageFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [dialogMode, setDialogMode] = useState<'create' | 'detail' | null>(null);
  const [selectedSession, setSelectedSession] = useState<GroomingSession | null>(null);
  const [cancelSessionData, setCancelSessionData] = useState<{
    id: string;
    session: GroomingSession;
  } | null>(null);
  const autoOpenedSessionIdRef = useRef<string | null>(null);
  const canReadGrooming = hasPermission('grooming.read');
  const canCreateGrooming = hasPermission('grooming.create');
  const canManageSessions = hasAnyPermission([
    'grooming.update',
    'grooming.start',
    'grooming.complete',
    'grooming.cancel',
  ]);
  const initialSearch = searchParams.get('search')?.trim() ?? '';
  const initialView = searchParams.get('view');
  const focusSessionId = searchParams.get('sessionId');

  const dataListState = useDataListCore<DisplayColumnId, never>({
    initialColumnOrder: TABLE_COLUMNS.map((col) => col.id as DisplayColumnId),
    initialVisibleColumns: [
      'session',
      'pet',
      'customer',
      'staff',
      'branch',
      'status',
      'start',
      'price',
      'created',
    ],
    initialTopFilterVisibility: {},
  });

  const { orderedVisibleColumns, visibleColumns, columnOrder, draggingColumnId } = dataListState;

  const renderActiveColumns = () => {
    return orderedVisibleColumns.map((id) => {
      const col = TABLE_COLUMNS.find((c) => c.id === id)!;
      return { ...col, id: id as DisplayColumnId };
    });
  };

  const [itemsPerColumn, setItemsPerColumn] = useState(4);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateSize = () => {
      const availableHeight = window.innerHeight - 360;
      const calc = Math.floor(availableHeight / 175);
      setItemsPerColumn(Math.max(2, calc));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadGrooming) {
      router.replace('/dashboard');
    }
  }, [canReadGrooming, isAuthLoading, router]);

  useEffect(() => {
    const handleOpenSettings = () =>
      setViewMode((prev) => (prev === 'pricing' ? 'kanban' : 'pricing'));
    window.addEventListener('openGroomingSettings', handleOpenSettings);
    return () => window.removeEventListener('openGroomingSettings', handleOpenSettings);
  }, []);

  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
      setPage(1);
    }
    if (initialView === 'list' || focusSessionId) {
      setViewMode('list');
    }
  }, [focusSessionId, initialSearch, initialView]);

  const sessionsQuery = useQuery({
    queryKey: ['grooming-sessions', 'all-branches'],
    queryFn: () => groomingApi.getSessions({ omitBranchId: true }),
    enabled: !isAuthLoading && canReadGrooming,
  });

  const staffQuery = useQuery({
    queryKey: ['staff', 'grooming-board'],
    queryFn: staffApi.getAll,
    enabled: !isAuthLoading && canReadGrooming,
  });

  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const staffOptions = (staffQuery.data ?? []).filter(
    (staff) => !['RESIGNED', 'QUIT'].includes(staff.status),
  );
  const branchOptions = useMemo(() => {
    const branchMap = new Map<string, { id: string; name: string; code?: string | null }>();

    allowedBranches.forEach((branch) => {
      branchMap.set(branch.id, { id: branch.id, name: branch.name });
    });
    sessions.forEach((session) => {
      if (!session.branchId) return;
      branchMap.set(session.branchId, {
        id: session.branchId,
        name: session.branch?.name ?? session.branchId,
        code: session.branch?.code,
      });
    });

    return Array.from(branchMap.values()).sort((left, right) =>
      left.name.localeCompare(right.name, 'vi'),
    );
  }, [allowedBranches, sessions]);
  const packageOptions = useMemo(() => {
    return Array.from(
      new Set(sessions.map((session) => session.packageCode).filter(Boolean) as string[]),
    ).sort((left, right) => left.localeCompare(right, 'vi'));
  }, [sessions]);

  useEffect(() => {
    if (
      !focusSessionId ||
      autoOpenedSessionIdRef.current === focusSessionId ||
      sessions.length === 0
    )
      return;
    const matchedSession = sessions.find((session) => session.id === focusSessionId);
    if (!matchedSession) return;
    autoOpenedSessionIdRef.current = focusSessionId;
    setSelectedSession(matchedSession);
    setDialogMode('detail');
    setViewMode('list');
  }, [focusSessionId, sessions]);

  const filteredSessions = useMemo(() => {
    const normalizedSearch = deferredSearch.trim().toLowerCase();

    return sessions.filter((session) => {
      if (statusFilter && session.status !== statusFilter) return false;
      if (
        staffFilter &&
        session.staffId !== staffFilter &&
        !session.assignedStaff?.some((staff) => staff.id === staffFilter)
      )
        return false;
      if (viewMode === 'list' && branchFilter && session.branchId !== branchFilter) return false;
      if (contactFilter && (session.contactStatus ?? 'UNCALLED') !== contactFilter) return false;
      if (packageFilter && session.packageCode !== packageFilter) return false;
      if (dateFilter && getDateKey(session.createdAt) !== dateFilter) return false;
      if (normalizedSearch && !getSearchText(session).includes(normalizedSearch)) return false;
      return true;
    });
  }, [
    branchFilter,
    contactFilter,
    dateFilter,
    deferredSearch,
    packageFilter,
    sessions,
    staffFilter,
    statusFilter,
    viewMode,
  ]);

  const sortedSessions = useMemo(
    () =>
      [...filteredSessions].sort(
        (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      ),
    [filteredSessions],
  );

  const paginatedSessions = sortedSessions.slice((page - 1) * pageSize, page * pageSize);
  const visibleRowIds = useMemo(
    () => paginatedSessions.map((session) => `g:${session.id}`),
    [paginatedSessions],
  );
  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);
  const selectedSessionIds = useMemo(
    () => Array.from(selectedRowIds).map((rowId) => rowId.replace(/^g:/, '')),
    [selectedRowIds],
  );

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: GroomingStatus; notes?: string }) =>
      groomingApi.updateSession({ id, status, ...(notes !== undefined ? { notes } : {}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] }),
    onError: (error: any) =>
      toast.error(error?.response?.data?.message || 'Không thể cập nhật trạng thái'),
  });

  const bulkStatusMutation = useMutation({
    mutationFn: async ({ ids, status }: { ids: string[]; status: GroomingStatus }) => {
      await Promise.all(ids.map((id) => groomingApi.updateSession({ id, status })));
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      toast.success(`Đã cập nhật ${variables.ids.length} phiên`);
      clearSelection();
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message || 'Không thể cập nhật hàng loạt'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => groomingApi.bulkDeleteSessions(ids),
    onSuccess: (result) => {
      if (result.deletedIds.length > 0)
        toast.success(`Đã xóa ${result.deletedIds.length} phiên grooming`);
      if (result.blocked.length > 0)
        toast.error(`${result.blocked.length} phiên grooming không thể xóa`);
      queryClient.invalidateQueries({ queryKey: ['grooming-sessions'] });
      clearSelection();
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message || 'Không thể xóa hàng loạt grooming'),
  });

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setStaffFilter('');
    setBranchFilter('');
    setContactFilter('');
    setPackageFilter('');
    setDateFilter('');
    setPage(1);
  };

  const handleDrop = (event: React.DragEvent, status: GroomingStatus) => {
    event.preventDefault();
    if (!canManageSessions) return;
    const id = event.dataTransfer.getData('sessionId');
    if (!id) return;
    const session = sessions.find((item) => item.id === id);
    if (!session || session.status === status) return;

    if (status === 'CANCELLED') {
      setCancelSessionData({ id, session });
      return;
    }

    updateStatusMutation.mutate({ id, status });
  };

  const handleConfirmCancel = (note: string) => {
    if (!cancelSessionData) return;
    const existingNotes = cancelSessionData.session.notes || '';
    const cancelNote = note.trim();
    const combinedNotes = cancelNote
      ? cancelNote + (existingNotes ? '\n' + existingNotes : '')
      : existingNotes;

    updateStatusMutation.mutate({
      id: cancelSessionData.id,
      status: 'CANCELLED',
      notes: combinedNotes || undefined,
    });
    setCancelSessionData(null);
  };

  const totalPages = Math.max(1, Math.ceil(filteredSessions.length / pageSize));
  const rangeStart = filteredSessions.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd =
    filteredSessions.length === 0 ? 0 : Math.min(filteredSessions.length, page * pageSize);
  const activeFilterCount = [
    statusFilter,
    staffFilter,
    viewMode === 'list' ? branchFilter : '',
    contactFilter,
    packageFilter,
    dateFilter,
  ].filter(Boolean).length;

  if (isAuthLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-gray-400">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadGrooming) {
    return (
      <div className="flex h-64 items-center justify-center text-gray-400">
        Đang chuyển hướng...
      </div>
    );
  }

  return (
    <DataListShell className="min-h-0 min-w-0">
      <PageTabs
        tabs={GROOMING_WORKSPACE_TABS}
        activeTab={viewMode}
        onChange={(tabId) => setViewMode(tabId as ViewMode)}
        sticky={false}
        fluid
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {viewMode === 'pricing' ? (
          <div className="custom-scrollbar flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
            <ServicePricingWorkspace mode="GROOMING" />
          </div>
        ) : (
          <>
            <DataListToolbar
              searchValue={search}
              onSearchChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              searchPlaceholder="Tìm theo thú cưng, khách, SĐT, mã phiên..."
              showColumnToggle={viewMode === 'list'}
              columnPanelContent={
                viewMode === 'list' && (
                  <DataListColumnPanel
                    columns={TABLE_COLUMNS.map((c) => ({ ...c }))}
                    columnOrder={columnOrder}
                    visibleColumns={visibleColumns}
                    sortInfo={{ columnId: 'index', direction: 'asc' }}
                    sortableColumns={new Set()}
                    draggingColumnId={draggingColumnId}
                    onToggle={(id) => dataListState.toggleColumn(id as DisplayColumnId)}
                    onReorder={(s, t) =>
                      dataListState.reorderColumn(s as DisplayColumnId, t as DisplayColumnId)
                    }
                    onDragStart={(id) => dataListState.setDraggingColumnId(id as DisplayColumnId)}
                    onDragEnd={() => dataListState.setDraggingColumnId(null)}
                  />
                )
              }
              filterSlot={
                <>
                  <select
                    value={statusFilter}
                    onChange={(event) => {
                      setStatusFilter(event.target.value as GroomingStatus | '');
                      setPage(1);
                    }}
                    className={toolbarSelectClass}
                  >
                    <option value="">Tất cả trạng thái</option>
                    {GROOMING_STATUS_ORDER.map((status) => (
                      <option key={status} value={status}>
                        {GROOMING_STATUS_META[status].label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={staffFilter}
                    onChange={(event) => {
                      setStaffFilter(event.target.value);
                      setPage(1);
                    }}
                    className={toolbarSelectClass}
                  >
                    <option value="">Tất cả nhân viên</option>
                    {staffOptions.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.fullName}
                      </option>
                    ))}
                  </select>
                  {viewMode === 'list' ? (
                    <select
                      value={branchFilter}
                      onChange={(event) => {
                        setBranchFilter(event.target.value);
                        setPage(1);
                      }}
                      className={toolbarSelectClass}
                    >
                      <option value="">Tất cả chi nhánh</option>
                      {branchOptions.map((branch) => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <input
                    type="date"
                    value={dateFilter}
                    onChange={(event) => {
                      setDateFilter(event.target.value);
                      setPage(1);
                    }}
                    className={toolbarSelectClass}
                  />
                </>
              }
            />

            <DataListFilterPanel onClearAll={clearFilters}>
              {viewMode === 'list' ? (
                <label className="space-y-2">
                  <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                    <MapPin size={14} className="text-primary-500" />
                    Chi nhánh
                  </span>
                  <select
                    value={branchFilter}
                    onChange={(event) => {
                      setBranchFilter(event.target.value);
                      setPage(1);
                    }}
                    className={filterSelectClass}
                  >
                    <option value="">Tất cả chi nhánh</option>
                    {branchOptions.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="space-y-2">
                <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                  <Phone size={14} className="text-primary-500" />
                  Liên hệ
                </span>
                <select
                  value={contactFilter}
                  onChange={(event) => {
                    setContactFilter(event.target.value as 'CALLED' | 'UNCALLED' | '');
                    setPage(1);
                  }}
                  className={filterSelectClass}
                >
                  <option value="">Tất cả liên hệ</option>
                  <option value="UNCALLED">Chưa gọi</option>
                  <option value="CALLED">Đã gọi</option>
                </select>
              </label>
              <label className="space-y-2">
                <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                  <Package size={14} className="text-primary-500" />
                  Gói SPA
                </span>
                <select
                  value={packageFilter}
                  onChange={(event) => {
                    setPackageFilter(event.target.value);
                    setPage(1);
                  }}
                  className={filterSelectClass}
                >
                  <option value="">Tất cả gói</option>
                  {packageOptions.map((packageCode) => (
                    <option key={packageCode} value={packageCode}>
                      {packageCode}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-2">
                <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                  <Tag size={14} className="text-primary-500" />
                  Trạng thái
                </span>
                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as GroomingStatus | '');
                    setPage(1);
                  }}
                  className={filterSelectClass}
                >
                  <option value="">Tất cả trạng thái</option>
                  {GROOMING_STATUS_ORDER.map((status) => (
                    <option key={status} value={status}>
                      {GROOMING_STATUS_META[status].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-2">
                <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                  <UserRound size={14} className="text-primary-500" />
                  Nhân viên
                </span>
                <select
                  value={staffFilter}
                  onChange={(event) => {
                    setStaffFilter(event.target.value);
                    setPage(1);
                  }}
                  className={filterSelectClass}
                >
                  <option value="">Tất cả nhân viên</option>
                  {staffOptions.map((staff) => (
                    <option key={staff.id} value={staff.id}>
                      {staff.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-2">
                <span className="text-foreground-muted inline-flex items-center gap-2 text-sm">
                  <CalendarDays size={14} className="text-primary-500" />
                  Ngày tạo
                </span>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(event) => {
                    setDateFilter(event.target.value);
                    setPage(1);
                  }}
                  className={filterInputClass}
                />
              </label>
            </DataListFilterPanel>

            {viewMode === 'kanban' ? (
              <div className="custom-scrollbar flex min-h-0 flex-1 gap-4 overflow-x-auto pb-2">
                {GROOMING_STATUS_ORDER.map((status) => {
                  const meta = GROOMING_STATUS_META[status];
                  const Icon = meta.icon;
                  const isFlexibleColumn = status === 'PENDING' || status === 'IN_PROGRESS';

                  const columnSessions = filteredSessions.filter((session) => {
                    if (session.status !== status) return false;
                    if (session.branchId !== activeBranchId) return false;

                    if (!dateFilter && (status === 'RETURNED' || status === 'CANCELLED')) {
                      const todayStr = getDateKey(new Date().toISOString());
                      // Lọc theo ngày cập nhật trạng thái (updatedAt), không phải ngày tạo
                      const sessionDateStr = getDateKey(session.updatedAt ?? session.createdAt);
                      if (todayStr !== sessionDateStr) return false;
                    }

                    return true;
                  });

                  const chunks: GroomingSession[][] = [];
                  if (isFlexibleColumn && columnSessions.length > 0) {
                    for (let i = 0; i < columnSessions.length; i += itemsPerColumn) {
                      chunks.push(columnSessions.slice(i, i + itemsPerColumn));
                    }
                  }

                  if (
                    !shouldShowGroomingKanbanColumn(
                      status,
                      columnSessions.length,
                      sessionsQuery.isLoading,
                    )
                  )
                    return null;

                  const isCancelledColumn = status === 'CANCELLED';

                  return (
                    <section
                      key={status}
                      className={cn(
                        'flex shrink-0 flex-col rounded-[28px] border',
                        meta.columnClassName,
                        isFlexibleColumn
                          ? 'w-auto min-w-[320px]'
                          : isCancelledColumn
                            ? 'w-[220px] min-w-[220px] overflow-hidden'
                            : 'w-[320px] min-w-[320px] overflow-hidden',
                      )}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => handleDrop(event, status)}
                    >
                      <div
                        className={cn(
                          'flex shrink-0 items-center justify-between px-4 py-3',
                          meta.headerClassName,
                        )}
                      >
                        <div className="flex items-center gap-2 text-sm font-bold">
                          <Icon size={16} />
                          {meta.columnTitle}
                        </div>
                        <span className="border-current/15 rounded-full border bg-white/10 px-2 py-1 text-xs font-semibold">
                          {columnSessions.length}
                        </span>
                      </div>
                      <div
                        className={cn(
                          'flex min-h-0 flex-1',
                          isFlexibleColumn
                            ? 'flex-row gap-4 overflow-hidden p-3'
                            : 'custom-scrollbar flex-col gap-2 overflow-y-auto overflow-x-hidden p-2',
                        )}
                      >
                        {sessionsQuery.isLoading ? (
                          <div className="border-border text-foreground-muted w-full rounded-2xl border border-dashed px-4 py-10 text-center text-sm">
                            Đang tải...
                          </div>
                        ) : columnSessions.length === 0 ? (
                          <div className="border-border text-foreground-muted w-[296px] rounded-2xl border border-dashed px-4 py-10 text-center text-sm">
                            Không có phiên nào trong cột này.
                          </div>
                        ) : isFlexibleColumn ? (
                          chunks.map((chunk, idx) => (
                            <div key={idx} className="flex w-[296px] shrink-0 flex-col gap-3">
                              {chunk.map((session) => (
                                <KanbanCard
                                  key={session.id}
                                  session={session}
                                  onOpen={(s) => {
                                    setSelectedSession(s);
                                    setDialogMode('detail');
                                  }}
                                />
                              ))}
                            </div>
                          ))
                        ) : isCancelledColumn ? (
                          columnSessions.map((session) => (
                            <KanbanCardCancelled
                              key={session.id}
                              session={session}
                              onOpen={(s) => {
                                setSelectedSession(s);
                                setDialogMode('detail');
                              }}
                            />
                          ))
                        ) : (
                          columnSessions.map((session) => (
                            <KanbanCard
                              key={session.id}
                              session={session}
                              onOpen={(s) => {
                                setSelectedSession(s);
                                setDialogMode('detail');
                              }}
                            />
                          ))
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <>
                <DataListTable
                  columns={renderActiveColumns()}
                  isLoading={sessionsQuery.isLoading}
                  isEmpty={!sessionsQuery.isLoading && paginatedSessions.length === 0}
                  emptyText="Không có phiên grooming phù hợp."
                  allSelected={allVisibleSelected}
                  onSelectAll={() => {
                    if (!canManageSessions) return;
                    toggleSelectAllVisible();
                  }}
                  footer={
                    <DataListPagination
                      page={page}
                      totalPages={totalPages}
                      pageSize={pageSize}
                      total={filteredSessions.length}
                      rangeStart={rangeStart}
                      rangeEnd={rangeEnd}
                      onPageChange={setPage}
                      onPageSizeChange={setPageSize}
                      pageSizeOptions={[12, 24, 48]}
                      attachedToTable
                    />
                  }
                  bulkBar={
                    selectedSessionIds.length > 0 ? (
                      <DataListBulkBar
                        selectedCount={selectedSessionIds.length}
                        onClear={clearSelection}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            bulkStatusMutation.mutate({
                              ids: selectedSessionIds,
                              status: 'IN_PROGRESS',
                            })
                          }
                          disabled={bulkStatusMutation.isPending}
                          className="inline-flex h-9 items-center gap-2 rounded-xl border border-sky-500/20 bg-sky-500/10 px-4 text-sm font-semibold text-sky-500 transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          Đang làm
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            bulkStatusMutation.mutate({
                              ids: selectedSessionIds,
                              status: 'CANCELLED',
                            })
                          }
                          disabled={bulkStatusMutation.isPending}
                          className="border-error/20 bg-error/10 text-error inline-flex h-9 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          <Trash2 size={14} />
                          Hủy phiên
                        </button>
                        {isSuperAdmin() ? (
                          <button
                            type="button"
                            onClick={async () => {
                              if (
                                await confirmDialog(
                                  `Xóa ${selectedSessionIds.length} phiên grooming đã chọn?`,
                                )
                              ) {
                                bulkDeleteMutation.mutate(selectedSessionIds);
                              }
                            }}
                            disabled={bulkDeleteMutation.isPending}
                            aria-label="Xóa DB"
                            title="Xóa DB"
                            className="border-error/20 bg-error/10 text-error inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                          </button>
                        ) : null}
                      </DataListBulkBar>
                    ) : undefined
                  }
                >
                  {paginatedSessions.map((session) => {
                    const rowId = `g:${session.id}`;
                    const isSelected = selectedRowIds.has(rowId);
                    return (
                      <tr
                        key={session.id}
                        onClick={async () => {
                          setSelectedSession(session);
                          setDialogMode('detail');
                        }}
                        className={cn(
                          'border-border/50 hover:bg-background-tertiary/50 h-9 cursor-pointer border-b text-[13px] transition-colors',
                          isSelected ? 'bg-primary-500/8' : 'bg-background-secondary',
                        )}
                      >
                        <td className="w-10 px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                          <TableCheckbox
                            checked={isSelected}
                            onCheckedChange={(_, shiftKey) => {
                              if (!canManageSessions) return;
                              toggleRowSelection(rowId, shiftKey);
                            }}
                          />
                        </td>
                        {orderedVisibleColumns.map((columnId) => {
                          switch (columnId) {
                            case 'session':
                              return (
                                <td key={columnId} className="whitespace-nowrap px-3 py-1.5">
                                  <span className="text-primary-600 dark:text-primary-400 font-mono text-xs font-semibold tabular-nums">
                                    {session.sessionCode || session.id.slice(-6).toUpperCase()}
                                  </span>
                                </td>
                              );
                            case 'pet':
                              return (
                                <td key={columnId} className="px-3 py-1.5">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <div className="border-primary-500/20 bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold uppercase">
                                      {session.petName?.charAt(0) || 'P'}
                                    </div>
                                    <span className="text-foreground-base truncate font-semibold">
                                      {session.petName}
                                    </span>
                                    {session.pet?.breed || session.pet?.species ? (
                                      <span className="text-foreground-muted truncate text-xs">
                                        · {session.pet?.breed || session.pet?.species}
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                              );
                            case 'customer':
                              return (
                                <td key={columnId} className="px-3 py-1.5">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span className="text-foreground-base truncate font-medium">
                                      {session.pet?.customer?.fullName || 'Khách lẻ'}
                                    </span>
                                    {session.pet?.customer?.phone ? (
                                      <span className="text-foreground-muted shrink-0 text-xs tabular-nums">
                                        · {session.pet.customer.phone}
                                      </span>
                                    ) : null}
                                  </div>
                                </td>
                              );
                            case 'branch':
                              return (
                                <td
                                  key={columnId}
                                  className="text-foreground-base whitespace-nowrap px-3 py-1.5"
                                >
                                  {(session as any).branch?.name || session.branchId || '-'}
                                </td>
                              );
                            case 'staff':
                              return (
                                <td
                                  key={columnId}
                                  className="text-foreground-base whitespace-nowrap px-3 py-1.5"
                                >
                                  {session.staff?.fullName || 'Chưa phân công'}
                                </td>
                              );
                            case 'status':
                              return (
                                <td key={columnId} className="whitespace-nowrap px-3 py-1.5">
                                  <GroomingStatusBadge
                                    status={session.status}
                                    className="px-2 py-0.5 text-[11.5px]"
                                  />
                                </td>
                              );
                            case 'start':
                              return (
                                <td
                                  key={columnId}
                                  className="text-foreground-muted whitespace-nowrap px-3 py-1.5 tabular-nums"
                                >
                                  {session.startTime
                                    ? formatGroomingDateTime(session.startTime)
                                    : '-'}
                                </td>
                              );
                            case 'price':
                              return (
                                <td
                                  key={columnId}
                                  className="text-primary-600 dark:text-primary-400 whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums"
                                >
                                  {formatGroomingMoney(session.price)}
                                </td>
                              );
                            case 'created':
                              return (
                                <td
                                  key={columnId}
                                  className="text-foreground-muted whitespace-nowrap px-3 py-1.5 text-xs tabular-nums"
                                >
                                  {formatGroomingDateTime(session.createdAt)}
                                </td>
                              );
                            default:
                              return null;
                          }
                        })}
                      </tr>
                    );
                  })}
                </DataListTable>
              </>
            )}
          </>
        )}

        {dialogMode ? (
          <GroomingSessionDialog
            isOpen={Boolean(dialogMode)}
            mode={dialogMode || 'create'}
            session={selectedSession}
            onClose={() => {
              setDialogMode(null);
              setSelectedSession(null);
              // Nếu dialog được mở từ URL ?sessionId=... (link từ trang Orders)
              // reset về kanban tổng quan, xóa URL params
              if (focusSessionId) {
                setViewMode('kanban');
                setSearch('');
                router.replace('/grooming');
              }
            }}
          />
        ) : null}
        {cancelSessionData && (
          <CancelNotesModal
            session={cancelSessionData.session}
            onConfirm={handleConfirmCancel}
            onCancel={() => setCancelSessionData(null)}
          />
        )}
      </div>
    </DataListShell>
  );
}
