'use client';

import dynamic from 'next/dynamic';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldAlert, Users } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageLayout';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { useAuthorization } from '@/hooks/useAuthorization';
import { rolesApi, settingsApi } from '@/lib/api';
import {
  BulkUpdateStaffDto,
  CreateStaffDto,
  Staff,
  staffApi,
  UpdateStaffDto,
} from '@/lib/api/staff.api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { StaffList } from './components/StaffList';

const TabRolesPermissions = dynamic(
  () =>
    import('./components/TabRolesPermissions').then((mod) => ({
      default: mod.TabRolesPermissions,
    })),
  {
    loading: () => (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang tải phân quyền...
      </div>
    ),
  },
);

const StaffFormModal = dynamic(
  () => import('./components/StaffFormModal').then((mod) => ({ default: mod.StaffFormModal })),
  { ssr: false },
);

type StaffTab = 'staff' | 'roles';
const STAFF_ASSIGNABLE_EXCLUDED_ROLE_CODES = new Set(['SUPER_ADMIN']);

const STAFF_TABS: PageTabItem[] = [
  { id: 'staff', label: 'Danh sách nhân viên', icon: Users },
  { id: 'roles', label: 'Phân quyền', icon: ShieldAlert },
];

export default function StaffManagementPage() {
  const router = useRouter();
  const {
    hasPermission,
    hasAnyPermission,
    isLoading: isAuthLoading,
    isSuperAdmin,
  } = useAuthorization();

  const canViewStaff = hasPermission('staff.read');
  const canReadRoles = hasPermission('role.read');
  const canCreateStaff = hasPermission('staff.create') && canReadRoles;
  const canEditStaff = hasPermission('staff.update') && canReadRoles;
  const canDeactivateStaff = hasPermission('staff.deactivate');
  const canImportStaffExcel = hasAnyPermission(['staff.create', 'staff.update']);
  const canViewRoles = hasAnyPermission(['role.read', 'staff.read']);

  const [activeTab, setActiveTab] = useState<StaffTab>('staff');
  const [staff, setStaff] = useState<Staff[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);

  const fetchStaff = useCallback(async () => {
    try {
      setLoading(true);
      const [staffData, rolesData, branchData] = await Promise.all([
        staffApi.getAll(),
        canReadRoles ? rolesApi.list() : Promise.resolve([]),
        settingsApi.getBranches().catch(() => []),
      ]);
      setStaff(staffData);
      setRoles(Array.isArray(rolesData) ? rolesData : []);
      setBranches(Array.isArray(branchData) ? branchData : []);
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Không thể tải danh sách nhân viên');
    } finally {
      setLoading(false);
    }
  }, [canReadRoles]);

  useEffect(() => {
    if (isAuthLoading) return;

    if (!canViewStaff) {
      router.replace('/dashboard');
      return;
    }

    void fetchStaff();
  }, [canViewStaff, isAuthLoading, router, fetchStaff]);

  const handleCreateOrUpdate = async (data: CreateStaffDto | UpdateStaffDto) => {
    if (selectedStaff) {
      await staffApi.update(selectedStaff.id, data as UpdateStaffDto);
    } else {
      await staffApi.create(data as CreateStaffDto);
    }
    await fetchStaff();
  };

  const handleDeactivate = async (id: string, name: string) => {
    const confirmed = await confirmDialog({
      title: 'Xóa vĩnh viễn nhân viên?',
      description: `Nhân viên "${name}" sẽ bị xóa. Hành động này không thể hoàn tác.`,
      confirmText: 'Xóa vĩnh viễn',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      await staffApi.deactivate(id);
      await fetchStaff();
      toast.success('Đã xóa nhân viên');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Có lỗi xảy ra');
    }
  };

  const handleBulkDeactivate = async (ids: string[]) => {
    const confirmed = await confirmDialog({
      title: `Xóa vĩnh viễn ${ids.length} nhân viên đã chọn?`,
      description: 'Các nhân viên đã chọn sẽ bị xóa. Hành động này không thể hoàn tác.',
      confirmText: 'Xóa vĩnh viễn',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      const result = await staffApi.bulkDeactivate(ids);
      await fetchStaff();
      if (result.deletedIds?.length > 0) {
        toast.success(`Đã xóa ${result.deletedIds.length} nhân viên`);
      }
      if (result.blocked.length > 0) {
        toast.warning(`${result.blocked.length} nhân viên không thể cập nhật`);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Có lỗi xảy ra');
    }
  };

  const handleBulkUpdate = async (ids: string[], updates: BulkUpdateStaffDto) => {
    try {
      await staffApi.bulkUpdate(ids, updates);
      await fetchStaff();
      toast.success('Đã cập nhật nhân viên');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Có lỗi xảy ra');
    }
  };

  const visibleTabs = useMemo(() => {
    return STAFF_TABS.filter((tab) => {
      if (tab.id === 'roles') return canViewRoles;
      return true;
    });
  }, [canViewRoles]);

  const assignableStaffRoles = useMemo(
    () => roles.filter((role) => !STAFF_ASSIGNABLE_EXCLUDED_ROLE_CODES.has(role.code)),
    [roles],
  );

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canViewStaff) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  return (
    <PageContainer maxWidth="full" variant="data-list">
      {visibleTabs.length > 1 ? (
        <PageTabs
          tabs={visibleTabs}
          activeTab={activeTab}
          onChange={(tabId) => setActiveTab(tabId as StaffTab)}
          rightSlot={
            <span className="text-foreground-muted text-[11.5px] font-medium tabular-nums">
              {staff.length} nhân viên
            </span>
          }
        />
      ) : null}

      <div
        key={activeTab}
        className="animate-fade-in flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5"
      >
        {activeTab === 'staff' ? (
          error ? (
            <div className="border-error/25 bg-error/10 text-error rounded-xl border p-6 text-center text-sm">
              {error}
              <div>
                <button
                  type="button"
                  onClick={() => void fetchStaff()}
                  className="border-error/25 bg-error/10 hover:bg-error/20 mt-4 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors"
                >
                  Thử lại
                </button>
              </div>
            </div>
          ) : loading ? (
            <div className="flex h-64 items-center justify-center">
              <div className="text-foreground-muted flex items-center gap-3 text-sm">
                <div className="border-border border-t-primary-500 h-5 w-5 animate-spin rounded-full border-2" />
                Đang tải danh sách nhân viên...
              </div>
            </div>
          ) : (
            <StaffList
              staffList={staff}
              roles={assignableStaffRoles}
              branches={branches}
              canEdit={canEditStaff}
              canDeactivate={canDeactivateStaff}
              canBulkDeactivate={canDeactivateStaff && isSuperAdmin()}
              canCreate={canCreateStaff}
              canImportExcel={canImportStaffExcel}
              onImported={fetchStaff}
              onCreate={() => {
                setSelectedStaff(null);
                setIsModalOpen(true);
              }}
              onEdit={(member) => {
                setSelectedStaff(member);
                setIsModalOpen(true);
              }}
              onDeactivate={handleDeactivate}
              onBulkDeactivate={handleBulkDeactivate}
              onBulkUpdate={handleBulkUpdate}
            />
          )
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <TabRolesPermissions />
          </div>
        )}
      </div>

      {isModalOpen ? (
        <StaffFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          initialData={selectedStaff}
          roles={assignableStaffRoles}
          branches={branches}
          onSave={handleCreateOrUpdate}
        />
      ) : null}
    </PageContainer>
  );
}
