'use client';
import Image from 'next/image';

import React, { useDeferredValue, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock,
  DollarSign,
  MapPin,
  Phone,
  Filter,
  ShieldAlert,
  Pin,
  PinOff,
  Plus,
  XCircle,
  Trash2,
} from 'lucide-react';
import dayjs from 'dayjs';
import { StaffImportExportDropdown } from '@/components/staff/StaffImportExportDropdown';
import { BulkUpdateStaffDto, Staff } from '@/lib/api/staff.api';
import { formatShiftTimeRange } from './shift-time';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormField,
  FormGrid,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
} from '@/components/ui/form-layout';
import {
  DataListShell,
  DataListToolbar,
  DataListFilterPanel,
  DataListColumnPanel,
  DataListTable,
  DataListPagination,
  DataListBulkBar,
  TableCheckbox,
  toolbarSelectClass,
  filterSelectClass,
  useDataListCore,
  useDataListSelection,
} from '@petshop/ui/data-list';

interface StaffListProps {
  staffList: Staff[];
  roles: any[];
  branches: Array<{ id: string; name: string }>;
  canEdit: boolean;
  canDeactivate: boolean;
  canBulkDeactivate: boolean;
  canCreate?: boolean;
  canImportExcel?: boolean;
  onCreate?: () => void;
  onImported?: () => void;
  onEdit: (staff: Staff) => void;
  onDeactivate: (id: string, name: string) => void;
  onBulkDeactivate: (ids: string[]) => void;
  onBulkUpdate: (ids: string[], updates: BulkUpdateStaffDto) => Promise<void> | void;
}

type DisplayColumnId =
  | 'avatar'
  | 'code'
  | 'staff'
  | 'role'
  | 'contact'
  | 'dob'
  | 'identity'
  | 'emergency'
  | 'branch'
  | 'employmentType'
  | 'joinDate'
  | 'seniority'
  | 'shift'
  | 'baseSalary'
  | 'spaCommission'
  | 'status';
type PinFilterId = 'role' | 'status';
type BulkAction = 'branch' | 'shift' | 'salary' | 'employmentType';

const COLUMN_OPTIONS: Array<{
  id: DisplayColumnId;
  label: string;
  sortable?: boolean;
  width?: string;
  minWidth?: string;
}> = [
  { id: 'avatar', label: 'Ảnh', width: 'w-14' },
  { id: 'code', label: 'Username', sortable: true, width: 'w-28' },
  { id: 'staff', label: 'Nhân viên', sortable: true, minWidth: 'min-w-[180px]' },
  { id: 'role', label: 'Vai trò', sortable: true, width: 'w-32' },
  { id: 'contact', label: 'Liên hệ', minWidth: 'min-w-[140px]' },
  { id: 'dob', label: 'Ngày sinh', sortable: true, width: 'w-28' },
  { id: 'identity', label: 'CCCD', sortable: true, minWidth: 'min-w-[130px]' },
  { id: 'emergency', label: 'Người thân', minWidth: 'min-w-[150px]' },
  { id: 'branch', label: 'Chi nhánh', minWidth: 'min-w-[120px]' },
  { id: 'employmentType', label: 'Loại hình', sortable: true, width: 'w-28' },
  { id: 'joinDate', label: 'Ngày vào làm', sortable: true, width: 'w-32' },
  { id: 'seniority', label: 'Thâm niên', sortable: true, width: 'w-32' },
  { id: 'shift', label: 'Ca làm', sortable: true, width: 'w-32' },
  { id: 'baseSalary', label: 'Lương cơ bản', sortable: true, minWidth: 'min-w-[140px]' },
  { id: 'spaCommission', label: '% Thưởng Spa', sortable: true, width: 'w-32' },
  { id: 'status', label: 'Trạng thái', sortable: true, width: 'w-32' },
];

const SORTABLE_COLUMNS = new Set<DisplayColumnId>(
  COLUMN_OPTIONS.filter((c) => c.sortable).map((c) => c.id),
);

const STATUS_CONFIG: Record<string, { label: string; badgeClass: string; icon: any }> = {
  WORKING: { label: 'Đang làm', badgeClass: 'badge-success', icon: CheckCircle2 },
  PROBATION: { label: 'Thử việc', badgeClass: 'badge-info', icon: Clock },
  LEAVE: { label: 'Nghỉ phép', badgeClass: 'badge-warning', icon: Clock },
  OFFICIAL: { label: 'Chính thức', badgeClass: 'badge-success', icon: CheckCircle2 },
  RESIGNED: { label: 'Đã nghỉ', badgeClass: 'badge-error', icon: XCircle },
  QUIT: { label: 'Thôi việc', badgeClass: 'badge-error', icon: XCircle },
};

function formatDate(value?: string | null) {
  return value ? dayjs(value).format('DD/MM/YYYY') : '--';
}

function formatCurrency(value?: number | null) {
  if (!value) return '--';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatEmploymentType(value?: string | null) {
  return value === 'PART_TIME' ? 'PART-TIME' : 'FULL-TIME';
}

function getSeniorityMonths(joinDate?: string | null) {
  if (!joinDate) return null;

  const startedAt = dayjs(joinDate);
  if (!startedAt.isValid()) return null;

  const totalMonths = dayjs().startOf('day').diff(startedAt.startOf('day'), 'month');
  return totalMonths >= 0 ? totalMonths : null;
}

function formatSeniority(joinDate?: string | null) {
  const totalMonths = getSeniorityMonths(joinDate);
  if (totalMonths === null) return '--';

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const parts: string[] = [];

  if (years > 0) parts.push(`${years} năm`);
  if (months > 0 || parts.length === 0) parts.push(`${months} tháng`);

  return parts.join(' ');
}

function formatShift(start?: string | null, end?: string | null) {
  return formatShiftTimeRange(start, end);
}

export function StaffList({
  staffList,
  roles,
  branches,
  canEdit,
  canDeactivate,
  canBulkDeactivate,
  canCreate = false,
  canImportExcel = false,
  onCreate,
  onImported,
  onEdit,
  onDeactivate,
  onBulkDeactivate,
  onBulkUpdate,
}: StaffListProps) {
  const router = useRouter();

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [bulkDraft, setBulkDraft] = useState({
    branchId: '',
    shiftStart: '08:00',
    shiftEnd: '17:00',
    baseSalary: '',
    employmentType: 'FULL_TIME',
  });
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  const dataListState = useDataListCore<DisplayColumnId, PinFilterId>({
    initialColumnOrder: COLUMN_OPTIONS.map((c) => c.id),
    initialVisibleColumns: COLUMN_OPTIONS.map((c) => c.id),
    initialTopFilterVisibility: { role: true, status: true },
    storageKey: 'staff-list-columns-v3',
  });

  const {
    topFilterVisibility,
    columnSort,
    orderedVisibleColumns,
    visibleColumns,
    columnOrder,
    draggingColumnId,
  } = dataListState;

  // Filter & Sort
  const processedStaff = useMemo(() => {
    const normalizedQuery = deferredSearch.trim().toLowerCase();

    let filtered = staffList.filter((member) => {
      const matchesSearch =
        !normalizedQuery ||
        member.fullName.toLowerCase().includes(normalizedQuery) ||
        member.phone?.includes(deferredSearch) ||
        member.email?.toLowerCase().includes(normalizedQuery) ||
        member.identityCode?.toLowerCase().includes(normalizedQuery) ||
        member.emergencyContactPhone?.includes(deferredSearch) ||
        member.username.toLowerCase().includes(normalizedQuery);

      const matchesStatus = statusFilter === 'ALL' || member.status === statusFilter;
      const matchesRole = roleFilter === 'ALL' || member.role?.id === roleFilter;

      return matchesSearch && matchesStatus && matchesRole;
    });

    if (columnSort.columnId && columnSort.direction) {
      const dir = columnSort.direction === 'asc' ? 1 : -1;
      filtered.sort((a, b) => {
        let cmp = 0;
        switch (columnSort.columnId) {
          case 'code':
            cmp = (a.username || '').localeCompare(b.username || '', 'vi');
            break;
          case 'staff':
            cmp = (a.fullName || '').localeCompare(b.fullName || '', 'vi');
            break;
          case 'role':
            cmp = (a.role?.name || '').localeCompare(b.role?.name || '', 'vi');
            break;
          case 'dob':
            cmp = dayjs(a.dob || 0).valueOf() - dayjs(b.dob || 0).valueOf();
            break;
          case 'identity':
            cmp = (a.identityCode || '').localeCompare(b.identityCode || '', 'vi');
            break;
          case 'employmentType':
            cmp = (a.employmentType || '').localeCompare(b.employmentType || '', 'vi');
            break;
          case 'joinDate':
            cmp = dayjs(a.joinDate || 0).valueOf() - dayjs(b.joinDate || 0).valueOf();
            break;
          case 'seniority':
            cmp =
              Number(getSeniorityMonths(a.joinDate) || 0) -
              Number(getSeniorityMonths(b.joinDate) || 0);
            break;
          case 'shift':
            cmp = formatShift(a.shiftStart, a.shiftEnd).localeCompare(
              formatShift(b.shiftStart, b.shiftEnd),
              'vi',
            );
            break;
          case 'baseSalary':
            cmp = Number(a.baseSalary || 0) - Number(b.baseSalary || 0);
            break;
          case 'spaCommission':
            cmp = Number(a.spaCommissionRate || 0) - Number(b.spaCommissionRate || 0);
            break;
          case 'status':
            cmp = (a.status || '').localeCompare(b.status || '', 'vi');
            break;
          default:
            cmp = 0;
        }
        return cmp * dir;
      });
    }

    return filtered;
  }, [staffList, deferredSearch, statusFilter, roleFilter, columnSort]);

  const total = processedStaff.length;
  const totalPages = Math.ceil(total / pageSize) || 1;
  const visibleStaff = processedStaff.slice((page - 1) * pageSize, page * pageSize);

  const visibleRowIds = useMemo(() => visibleStaff.map((s) => `staff:${s.id}`), [visibleStaff]);

  const {
    selectedRowIds,
    toggleRowSelection,
    toggleSelectAllVisible,
    clearSelection,
    allVisibleSelected,
  } = useDataListSelection(visibleRowIds);
  const selectedStaffIds = useMemo(
    () => Array.from(selectedRowIds).map((id) => id.replace(/^staff:/, '')),
    [selectedRowIds],
  );

  const clearFilters = () => {
    setSearch('');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  };

  const tableColumns = orderedVisibleColumns.map((colId) => {
    const c = COLUMN_OPTIONS.find((opt) => opt.id === colId)!;
    return { ...c, id: colId as DisplayColumnId };
  });

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = total === 0 ? 0 : Math.min(total, page * pageSize);

  const openBulkAction = (action: BulkAction) => {
    setBulkAction(action);
  };

  const closeBulkAction = () => {
    if (isBulkSaving) return;
    setBulkAction(null);
  };

  const submitBulkAction = async () => {
    if (!bulkAction || selectedStaffIds.length === 0) return;

    const updates: BulkUpdateStaffDto = {};
    if (bulkAction === 'branch') updates.branchId = bulkDraft.branchId || null;
    if (bulkAction === 'shift') {
      updates.shiftStart = bulkDraft.shiftStart || null;
      updates.shiftEnd = bulkDraft.shiftEnd || null;
    }
    if (bulkAction === 'salary')
      updates.baseSalary = bulkDraft.baseSalary ? Number(bulkDraft.baseSalary) : null;
    if (bulkAction === 'employmentType') updates.employmentType = bulkDraft.employmentType;

    setIsBulkSaving(true);
    try {
      await onBulkUpdate(selectedStaffIds, updates);
      clearSelection();
      setBulkAction(null);
    } finally {
      setIsBulkSaving(false);
    }
  };

  const bulkTitle =
    bulkAction === 'branch'
      ? 'Đổi chi nhánh'
      : bulkAction === 'shift'
        ? 'Đổi giờ làm'
        : bulkAction === 'salary'
          ? 'Đổi lương'
          : bulkAction === 'employmentType'
            ? 'Đổi loại hình'
            : '';

  return (
    <DataListShell>
      <DataListToolbar
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Tìm kiếm nhân viên..."
        showColumnToggle={true}
        showFilterToggle={true}
        filterSlot={
          <>
            {topFilterVisibility.role && roles.length > 0 && (
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className={toolbarSelectClass}
              >
                <option value="ALL">Tất cả chức vụ</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}

            {topFilterVisibility.status && (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className={toolbarSelectClass}
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="WORKING">Đang làm việc</option>
                <option value="OFFICIAL">Chính thức</option>
                <option value="PROBATION">Thử việc</option>
                <option value="LEAVE">Nghỉ phép</option>
                <option value="RESIGNED">Đã nghỉ</option>
                <option value="QUIT">Thôi việc</option>
              </select>
            )}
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
            onReorder={(src, tgt) =>
              dataListState.reorderColumn(src as DisplayColumnId, tgt as DisplayColumnId)
            }
            onToggleSort={(id) => dataListState.toggleColumnSort(id as DisplayColumnId)}
            onDragStart={(id) => dataListState.setDraggingColumnId(id as DisplayColumnId)}
            onDragEnd={() => dataListState.setDraggingColumnId(null)}
          />
        }
        extraActions={
          <div className="flex items-center gap-2">
            {onImported && canImportExcel ? (
              <StaffImportExportDropdown canImport={canImportExcel} onImported={onImported} />
            ) : null}
            {canCreate && onCreate ? (
              <button
                type="button"
                onClick={onCreate}
                className="bg-primary-600 shadow-xs hover:bg-primary-700 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white transition-colors"
              >
                <Plus size={14} />
                Thêm nhân viên
              </button>
            ) : null}
          </div>
        }
      />

      <DataListFilterPanel onClearAll={clearFilters}>
        {roles.length > 0 && (
          <label className="space-y-2">
            <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-2">
                <ShieldAlert size={14} className="text-primary-500" />
                Vai trò
              </span>
              <button
                type="button"
                onClick={() => dataListState.toggleTopFilterVisibility('role')}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                  topFilterVisibility.role
                    ? 'bg-primary-500/12 text-primary-500'
                    : 'text-foreground-muted hover:text-foreground'
                }`}
              >
                {topFilterVisibility.role ? <Pin size={12} /> : <PinOff size={12} />}
              </button>
            </span>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className={filterSelectClass}
            >
              <option value="ALL">Tất cả chức vụ</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="space-y-2">
          <span className="text-foreground-muted flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2">
              <Filter size={14} className="text-primary-500" />
              Trạng thái
            </span>
            <button
              type="button"
              onClick={() => dataListState.toggleTopFilterVisibility('status')}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                topFilterVisibility.status
                  ? 'bg-primary-500/12 text-primary-500'
                  : 'text-foreground-muted hover:text-foreground'
              }`}
            >
              {topFilterVisibility.status ? <Pin size={12} /> : <PinOff size={12} />}
            </button>
          </span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className={filterSelectClass}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="WORKING">Đang làm việc</option>
            <option value="OFFICIAL">Chính thức</option>
            <option value="PROBATION">Thử việc</option>
            <option value="LEAVE">Nghỉ phép</option>
            <option value="RESIGNED">Đã nghỉ</option>
            <option value="QUIT">Thôi việc</option>
          </select>
        </label>
      </DataListFilterPanel>

      <DataListTable
        columns={tableColumns}
        isLoading={false}
        isEmpty={visibleStaff.length === 0}
        emptyText="Không tìm thấy nhân viên nào phù hợp."
        allSelected={allVisibleSelected}
        onSelectAll={toggleSelectAllVisible}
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
              <p className="text-foreground-muted shrink-0 text-xs">
                Tổng <strong className="text-foreground">{total}</strong> nhân viên
                {search && <span> · tìm kiếm &quot;{search}&quot;</span>}
              </p>
            }
          />
        }
        bulkBar={
          selectedRowIds.size > 0 ? (
            <DataListBulkBar selectedCount={selectedRowIds.size} onClear={clearSelection}>
              {canBulkDeactivate ? (
                <>
                  <button
                    type="button"
                    onClick={() => openBulkAction('branch')}
                    className="border-border bg-background-secondary text-foreground hover:bg-background-tertiary inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors"
                  >
                    <Building2 size={13} /> Chi nhánh
                  </button>
                  <button
                    type="button"
                    onClick={() => openBulkAction('shift')}
                    className="border-border bg-background-secondary text-foreground hover:bg-background-tertiary inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors"
                  >
                    <Clock size={13} /> Giờ làm
                  </button>
                  <button
                    type="button"
                    onClick={() => openBulkAction('salary')}
                    className="border-border bg-background-secondary text-foreground hover:bg-background-tertiary inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors"
                  >
                    <DollarSign size={13} /> Lương
                  </button>
                  <button
                    type="button"
                    onClick={() => openBulkAction('employmentType')}
                    className="border-border bg-background-secondary text-foreground hover:bg-background-tertiary inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors"
                  >
                    <BriefcaseBusiness size={13} /> Loại hình
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onBulkDeactivate(selectedStaffIds);
                      clearSelection();
                    }}
                    aria-label="Xóa khỏi DB"
                    title="Xóa khỏi DB"
                    className="border-error/20 bg-error/10 text-error hover:bg-error/20 inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors"
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              ) : (
                <span className="text-foreground-muted text-sm">Chon thao tác hàng loạt</span>
              )}
            </DataListBulkBar>
          ) : undefined
        }
      >
        {visibleStaff.map((staff) => {
          const rowId = `staff:${staff.id}`;
          const isSelected = selectedRowIds.has(rowId);
          const statusConf = STATUS_CONFIG[staff.status] || STATUS_CONFIG.WORKING;
          const StatusIcon = statusConf.icon;

          return (
            <tr
              key={staff.id}
              className={`border-border/50 hover:bg-background-tertiary/50 group cursor-pointer border-b transition-colors ${isSelected ? 'bg-primary-500/5' : ''}`}
              onClick={() => router.push(`/staff/${staff.username}`)}
            >
              <td className="w-10 px-4 py-2" onClick={(e) => e.stopPropagation()}>
                <TableCheckbox
                  checked={isSelected}
                  onCheckedChange={(c, s) => toggleRowSelection(rowId, s)}
                />
              </td>

              {orderedVisibleColumns.map((colId) => {
                switch (colId) {
                  case 'avatar':
                    return (
                      <td
                        key={colId}
                        className="w-14 px-3 py-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="border-border bg-background-tertiary flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
                          {staff.avatar ? (
                            <Image
                              src={staff.avatar}
                              alt={staff.fullName}
                              className="h-full w-full object-cover"
                              width={400}
                              height={400}
                              unoptimized
                            />
                          ) : (
                            <span className="text-foreground-muted text-xs font-bold uppercase">
                              {staff.fullName
                                .split(' ')
                                .map((p) => p[0])
                                .slice(-2)
                                .join('')}
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  case 'code':
                    return (
                      <td key={colId} className="w-24 px-3 py-2">
                        <span className="bg-primary-500/10 text-primary-700 dark:text-primary-400 rounded-md px-2 py-0.5 font-mono text-xs font-semibold">
                          {staff.username || '--'}
                        </span>
                      </td>
                    );
                  case 'staff':
                    return (
                      <td key={colId} className="min-w-[180px] px-3 py-2">
                        <div className="text-foreground-base text-[13px] font-semibold">
                          {staff.fullName}
                        </div>
                        <div className="text-foreground-muted text-[11.5px]">@{staff.username}</div>
                      </td>
                    );
                  case 'role':
                    return (
                      <td key={colId} className="w-32 px-3 py-2">
                        <span className="border-border bg-background-tertiary text-foreground-secondary inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium">
                          {staff.role?.name || 'Nhân viên'}
                        </span>
                      </td>
                    );
                  case 'contact':
                    return (
                      <td key={colId} className="min-w-[140px] px-3 py-2">
                        <div className="text-foreground-base flex items-center gap-1.5 text-[13px] tabular-nums">
                          <Phone size={12} className="text-foreground-muted" />
                          <span>{staff.phone || '--'}</span>
                        </div>
                        {staff.email && (
                          <div className="text-foreground-muted truncate text-[11.5px]">
                            {staff.email}
                          </div>
                        )}
                      </td>
                    );
                  case 'dob':
                    return (
                      <td
                        key={colId}
                        className="text-foreground-secondary w-28 px-3 py-2 text-[13px] tabular-nums"
                      >
                        {formatDate(staff.dob)}
                      </td>
                    );
                  case 'identity':
                    return (
                      <td key={colId} className="min-w-[130px] px-3 py-2">
                        <span className="text-foreground-secondary font-mono text-xs">
                          {staff.identityCode || '--'}
                        </span>
                      </td>
                    );
                  case 'emergency':
                    return (
                      <td key={colId} className="min-w-[150px] px-3 py-2">
                        <div className="text-foreground-secondary text-[13px] tabular-nums">
                          {staff.emergencyContactPhone || '--'}
                        </div>
                        {staff.emergencyContactTitle && (
                          <div className="text-foreground-muted truncate text-[11.5px]">
                            {staff.emergencyContactTitle}
                          </div>
                        )}
                      </td>
                    );
                  case 'branch':
                    return (
                      <td key={colId} className="min-w-[120px] px-3 py-2">
                        <div className="flex items-center gap-1">
                          <MapPin size={12} className="text-foreground-muted shrink-0" />
                          <span className="text-foreground-muted line-clamp-1 text-xs">
                            {staff.branch?.name || 'Chưa gán'}
                          </span>
                        </div>
                      </td>
                    );
                  case 'employmentType':
                    return (
                      <td key={colId} className="w-28 px-3 py-2">
                        <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
                          {formatEmploymentType(staff.employmentType)}
                        </span>
                      </td>
                    );
                  case 'joinDate':
                    return (
                      <td
                        key={colId}
                        className="text-foreground-secondary w-32 px-3 py-2 text-[13px] font-medium tabular-nums"
                      >
                        {formatDate(staff.joinDate)}
                      </td>
                    );
                  case 'seniority':
                    return (
                      <td
                        key={colId}
                        className="text-foreground-secondary w-32 px-3 py-2 text-[13px] font-medium"
                      >
                        {formatSeniority(staff.joinDate)}
                      </td>
                    );
                  case 'shift':
                    return (
                      <td
                        key={colId}
                        className="text-foreground-base min-w-[150px] px-3 py-2 text-[13px] font-semibold tabular-nums"
                      >
                        <span className="whitespace-nowrap">
                          {formatShift(staff.shiftStart, staff.shiftEnd)}
                        </span>
                      </td>
                    );
                  case 'baseSalary':
                    return (
                      <td
                        key={colId}
                        className="text-primary-600 dark:text-primary-400 min-w-[140px] px-3 py-2 text-right text-[13px] font-semibold tabular-nums"
                      >
                        {formatCurrency(staff.baseSalary)}
                      </td>
                    );
                  case 'spaCommission':
                    return (
                      <td
                        key={colId}
                        className="text-foreground-base w-32 px-3 py-2 text-[13px] font-semibold tabular-nums"
                      >
                        {staff.spaCommissionRate ? `${staff.spaCommissionRate}%` : '--%'}
                      </td>
                    );
                  case 'status':
                    return (
                      <td key={colId} className="w-32 px-3 py-2">
                        <span className={statusConf.badgeClass}>
                          <StatusIcon size={11} />
                          {statusConf.label}
                        </span>
                      </td>
                    );
                  default:
                    return <td key={colId} />;
                }
              })}
            </tr>
          );
        })}
      </DataListTable>

      <AppDialog
        open={Boolean(bulkAction)}
        onOpenChange={(open) => {
          if (!open) closeBulkAction();
        }}
        title={bulkTitle}
        description={`Áp dụng cho ${selectedStaffIds.length} nhân viên đã chọn.`}
        maxWidth="sm"
        footer={
          <>
            <button
              type="button"
              onClick={closeBulkAction}
              disabled={isBulkSaving}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void submitBulkAction()}
              disabled={isBulkSaving || selectedStaffIds.length === 0}
              className={uiButtonPrimaryClass}
            >
              {isBulkSaving ? 'Đang lưu...' : 'Áp dụng'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {bulkAction === 'branch' ? (
            <FormField label="Chi nhánh">
              <select
                value={bulkDraft.branchId}
                onChange={(event) =>
                  setBulkDraft((draft) => ({ ...draft, branchId: event.target.value }))
                }
                className={uiSelectClass}
              >
                <option value="">Chưa gán</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </FormField>
          ) : null}

          {bulkAction === 'shift' ? (
            <FormGrid cols={2}>
              <FormField label="Bắt đầu">
                <input
                  type="time"
                  value={bulkDraft.shiftStart}
                  onChange={(event) =>
                    setBulkDraft((draft) => ({ ...draft, shiftStart: event.target.value }))
                  }
                  className={uiInputClass}
                />
              </FormField>
              <FormField label="Kết thúc">
                <input
                  type="time"
                  value={bulkDraft.shiftEnd}
                  onChange={(event) =>
                    setBulkDraft((draft) => ({ ...draft, shiftEnd: event.target.value }))
                  }
                  className={uiInputClass}
                />
              </FormField>
            </FormGrid>
          ) : null}

          {bulkAction === 'salary' ? (
            <FormField label="Lương cơ bản">
              <input
                type="number"
                min="0"
                value={bulkDraft.baseSalary}
                onChange={(event) =>
                  setBulkDraft((draft) => ({ ...draft, baseSalary: event.target.value }))
                }
                placeholder="12000000"
                className={uiInputClass}
              />
            </FormField>
          ) : null}

          {bulkAction === 'employmentType' ? (
            <FormField label="Loại hình">
              <select
                value={bulkDraft.employmentType}
                onChange={(event) =>
                  setBulkDraft((draft) => ({ ...draft, employmentType: event.target.value }))
                }
                className={uiSelectClass}
              >
                <option value="FULL_TIME">FULL-TIME</option>
                <option value="PART_TIME">PART-TIME</option>
                <option value="CONTRACT">CONTRACT</option>
                <option value="INTERN">INTERN</option>
              </select>
            </FormField>
          ) : null}
        </div>
      </AppDialog>
    </DataListShell>
  );
}
