'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Briefcase,
  Calendar,
  DollarSign,
  Edit,
  FileText,
  History,
  Key,
  Shield,
} from 'lucide-react';
import dayjs from 'dayjs';
import { useAuthorization } from '@/hooks/useAuthorization';
import { Staff, staffApi, UpdateStaffDto } from '@/lib/api/staff.api';
import { formatShiftTimeRange } from '../components/shift-time';
import type { MonthlyPerformance } from './components/PerformanceChart';
import { api, settingsApi } from '@/lib/api';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  FormGrid,
  FormSection,
  FormWorkspace,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
} from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

const ChangePasswordModal = dynamic(
  () =>
    import('../components/ChangePasswordModal').then((mod) => ({
      default: mod.ChangePasswordModal,
    })),
  { ssr: false },
);
const SelfProfileModal = dynamic(
  () => import('../components/SelfProfileModal').then((mod) => ({ default: mod.SelfProfileModal })),
  { ssr: false },
);
const StaffFormModal = dynamic(
  () => import('../components/StaffFormModal').then((mod) => ({ default: mod.StaffFormModal })),
  { ssr: false },
);
const UpdateStatusModal = dynamic(
  () =>
    import('../components/UpdateStatusModal').then((mod) => ({ default: mod.UpdateStatusModal })),
  { ssr: false },
);
const StaffDocumentsTab = dynamic(
  () =>
    import('./components/StaffDocumentsTab').then((mod) => ({ default: mod.StaffDocumentsTab })),
  {
    loading: () => (
      <div className="border-border bg-background-secondary h-48 animate-pulse rounded-xl border" />
    ),
  },
);
const StaffHistoryTab = dynamic(
  () => import('./components/StaffHistoryTab').then((mod) => ({ default: mod.StaffHistoryTab })),
  {
    loading: () => (
      <div className="border-border bg-background-secondary h-48 animate-pulse rounded-xl border" />
    ),
  },
);
const PerformanceChart = dynamic(
  () => import('./components/PerformanceChart').then((mod) => ({ default: mod.PerformanceChart })),
  {
    ssr: false,
    loading: () => (
      <div className="border-border bg-background-secondary h-64 animate-pulse rounded-xl border" />
    ),
  },
);

type StaffDetailTab = 'OVERVIEW' | 'DOCS' | 'HISTORY';

interface StaffPerformance {
  monthlyRevenue: number;
  monthlySpaSessions: number;
  monthlyOrders: number;
}

interface BranchRole {
  role: string;
  branch: string;
}

interface BranchOption {
  id: string;
  name: string;
  address?: string | null;
}

export default function StaffDetailPage() {
  const params = useParams();
  const router = useRouter();
  const username = params.username as string;

  const { user, hasPermission, isLoading: isAuthLoading } = useAuthorization();
  const canViewStaff = hasPermission('staff.read');
  const canUpdateStaff = hasPermission('staff.update');
  const canDeactivateStaff = hasPermission('staff.deactivate');
  const isOwnProfileRoute = user?.username === username || user?.id === username;

  const [staff, setStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StaffDetailTab>('OVERVIEW');
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showSelfProfileModal, setShowSelfProfileModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [roles, setRoles] = useState<any[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);

  const [performance, setPerformance] = useState<StaffPerformance>({
    monthlyRevenue: 0,
    monthlySpaSessions: 0,
    monthlyOrders: 0,
  });

  const [performanceChartData, setPerformanceChartData] = useState<MonthlyPerformance[]>([]);
  const [, setBranchRoles] = useState<BranchRole[]>([]);

  const loadStaff = useCallback(async () => {
    if (!username) return;

    try {
      setLoading(true);
      const [data, perfData, rolesData, allRolesRes, branchData] = await Promise.all([
        isOwnProfileRoute ? staffApi.getSelf() : staffApi.getById(username),
        isOwnProfileRoute
          ? staffApi.getSelfPerformance().catch(() => null)
          : staffApi.getPerformance(username).catch(() => null),
        isOwnProfileRoute
          ? staffApi.getSelfBranchRoles().catch(() => [])
          : staffApi.getBranchRoles(username).catch(() => []),
        canUpdateStaff
          ? api.get('/roles').catch(() => ({ data: { data: [] } }))
          : Promise.resolve({ data: { data: [] } }),
        canUpdateStaff ? settingsApi.getBranches().catch(() => []) : Promise.resolve([]),
      ]);
      setStaff(data);
      if (allRolesRes && (allRolesRes.data?.data || allRolesRes.data)) {
        setRoles(allRolesRes.data.data || allRolesRes.data || []);
      }
      setBranches(Array.isArray(branchData) ? branchData : []);

      if (perfData) {
        setPerformance({
          monthlyRevenue: perfData.monthlyRevenue || 0,
          monthlySpaSessions: perfData.monthlySpaSessions || 0,
          monthlyOrders: perfData.monthlyOrders || 0,
        });
        if (perfData.chartData) {
          setPerformanceChartData(perfData.chartData);
        }
      }

      setBranchRoles(rolesData);
    } catch (error) {
      console.error(error);
      toast.error('Không tìm thấy nhân viên');
      router.push('/staff');
    } finally {
      setLoading(false);
    }
  }, [username, isOwnProfileRoute, canUpdateStaff, router]);

  useEffect(() => {
    if (isAuthLoading) return;

    if (!canViewStaff && !isOwnProfileRoute) {
      router.replace('/dashboard');
      return;
    }

    void loadStaff();
  }, [canViewStaff, isAuthLoading, isOwnProfileRoute, router, loadStaff]);

  const detailTabs = useMemo<PageTabItem[]>(
    () => [
      { id: 'OVERVIEW', label: 'Tổng quan', icon: Briefcase },
      { id: 'DOCS', label: 'Tài liệu', icon: FileText },
      { id: 'HISTORY', label: 'Lịch sử', icon: History },
    ],
    [],
  );

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '--';
    return dayjs(dateStr).format('DD/MM/YYYY');
  };

  const getTenure = (joinDate: string | null | undefined) => {
    if (!joinDate) return '--';

    const startedAt = dayjs(joinDate);
    if (!startedAt.isValid()) return '--';

    const totalMonths = dayjs().startOf('day').diff(startedAt.startOf('day'), 'month');
    if (totalMonths < 0) return '--';

    const years = Math.floor(totalMonths / 12);
    const months = totalMonths % 12;
    const parts: string[] = [];

    if (years > 0) parts.push(`${years} năm`);
    if (months > 0 || parts.length === 0) parts.push(`${months} tháng`);

    return parts.join(' ');
  };

  if (isAuthLoading || loading) {
    return (
      <div className="flex h-64 w-full items-center justify-center">
        <div className="border-border border-t-primary-500 h-7 w-7 animate-spin rounded-full border-2" />
      </div>
    );
  }

  if (!canViewStaff && !isOwnProfileRoute) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center text-sm">
        Đang chuyển hướng...
      </div>
    );
  }

  if (!staff) {
    return null;
  }

  const isSelfProfile = user?.id === staff.id || user?.username === staff.username;
  const canShowActions = isSelfProfile || canUpdateStaff || canDeactivateStaff;

  const statusMap: Record<string, { label: string; badgeClass: string; dotClass: string }> = {
    WORKING: {
      label: 'Chính thức',
      badgeClass: 'border-primary-500/25 bg-primary-500/10 text-primary-700 dark:text-primary-400',
      dotClass: 'bg-primary-500',
    },
    OFFICIAL: {
      label: 'Chính thức',
      badgeClass: 'border-primary-500/25 bg-primary-500/10 text-primary-700 dark:text-primary-400',
      dotClass: 'bg-primary-500',
    },
    PROBATION: {
      label: 'Thử việc',
      badgeClass: 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-400',
      dotClass: 'bg-blue-500',
    },
    LEAVE: {
      label: 'Tạm nghỉ',
      badgeClass: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
      dotClass: 'bg-amber-500',
    },
    LEAVING: {
      label: 'Sắp nghỉ',
      badgeClass: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400',
      dotClass: 'bg-amber-500',
    },
    RESIGNED: {
      label: 'Đã nghỉ',
      badgeClass: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400',
      dotClass: 'bg-rose-500',
    },
    QUIT: {
      label: 'Bỏ việc',
      badgeClass: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400',
      dotClass: 'bg-rose-500',
    },
  };
  const staffStatus = statusMap[staff.status] || statusMap.WORKING;

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col">
      <PageTabs
        tabs={detailTabs}
        activeTab={activeTab}
        onChange={(tabId) => setActiveTab(tabId as StaffDetailTab)}
        rightSlot={
          <Link
            href="/staff"
            className="text-foreground-muted hover:text-primary-600 dark:hover:text-primary-400 inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
          >
            <ArrowLeft size={14} />
            Danh sách nhân viên
          </Link>
        }
      />

      <FormWorkspace className="max-w-[1040px]">
        {/* Breadcrumb + actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-foreground-muted flex items-center gap-2 text-[13px]">
            <Link
              href="/staff"
              className="hover:text-primary-600 dark:hover:text-primary-400 inline-flex items-center gap-1 transition-colors"
            >
              <ArrowLeft size={14} />
              Nhân viên
            </Link>
            <span className="text-border">/</span>
            <span className="text-foreground-base font-semibold">{staff.fullName}</span>
          </div>

          {canShowActions ? (
            <div className="flex flex-wrap items-center gap-2">
              {isSelfProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPasswordModal(true)}
                    className={cn(uiButtonSecondaryClass, 'h-8 w-8 p-0')}
                    title="Đổi mật khẩu"
                  >
                    <Key size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSelfProfileModal(true)}
                    className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
                  >
                    <Edit size={14} />
                    Cập nhật cá nhân
                  </button>
                </>
              ) : null}
              {canUpdateStaff ? (
                <>
                  {!isSelfProfile ? (
                    <button
                      type="button"
                      onClick={() => setShowPasswordModal(true)}
                      className={cn(uiButtonSecondaryClass, 'h-8 w-8 p-0')}
                      title="Đổi mật khẩu"
                    >
                      <Key size={15} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowUpdateModal(true)}
                    className={cn(uiButtonPrimaryClass, 'h-8 px-3 text-xs')}
                  >
                    <Edit size={14} />
                    Sửa thông tin
                  </button>
                </>
              ) : null}
              {canDeactivateStaff ? (
                <button
                  type="button"
                  onClick={() => setShowStatusModal(true)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-400"
                  title="Cập nhật trạng thái"
                >
                  <Shield size={15} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Profile Summary Card */}
        <FormSection>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center">
              <div className="border-border bg-background-tertiary h-16 w-16 shrink-0 overflow-hidden rounded-xl border sm:h-20 sm:w-20">
                {staff.avatar ? (
                  <Image
                    src={staff.avatar}
                    alt={staff.fullName}
                    className="h-full w-full cursor-zoom-in object-cover"
                    onClick={() => setPreviewImage(staff.avatar!)}
                    width={400}
                    height={400}
                    unoptimized
                  />
                ) : (
                  <div className="text-foreground-muted flex h-full w-full items-center justify-center text-2xl font-bold">
                    {staff.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <h1 className="text-foreground-base truncate text-lg font-bold sm:text-xl">
                    {staff.fullName}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${staffStatus.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${staffStatus.dotClass}`} />
                    {staffStatus.label}
                  </span>
                  <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
                    {staff.employmentType === 'PART_TIME' ? 'PART-TIME' : 'FULL-TIME'}
                  </span>
                </div>

                <p className="text-foreground-muted text-[13px]">
                  @{staff.username} · {staff.phone || 'Chưa có SĐT'} ·{' '}
                  <span className="text-foreground-base font-medium">
                    {staff.role?.name || 'Nhân viên'}
                  </span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:flex">
              <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
                <div className="text-foreground-muted mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                  <DollarSign size={13} className="text-primary-600 dark:text-primary-400" />
                  Doanh số tháng
                </div>
                <div className="text-foreground-base text-base font-bold tabular-nums sm:text-lg">
                  {formatCurrency(performance.monthlyRevenue)}
                </div>
              </div>
              <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
                <div className="text-foreground-muted mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                  <Activity size={13} className="text-primary-600 dark:text-primary-400" />
                  Spa tháng
                </div>
                <div className="text-foreground-base text-base font-bold tabular-nums sm:text-lg">
                  {performance.monthlySpaSessions} ca
                </div>
              </div>
            </div>
          </div>
        </FormSection>

        {/* Tab Content */}
        <div key={activeTab} className="animate-fade-in min-w-0">
          {activeTab === 'OVERVIEW' ? (
            <FormGrid cols={2} className="gap-3.5">
              <FormSection title="Thông tin cơ bản" icon={<Briefcase size={15} />}>
                <div className="space-y-2.5 text-[13px]">
                  {[
                    { label: 'Vai trò chính', value: staff.role?.name || 'Nhân viên' },
                    { label: 'Chi nhánh chính', value: staff.branch?.name || 'Chưa gán' },
                    { label: 'Ngày sinh', value: formatDate(staff.dob) },
                    { label: 'Email', value: staff.email || '--' },
                    { label: 'SĐT người thân', value: staff.emergencyContactPhone || '--' },
                    { label: 'Số CCCD', value: staff.identityCode || '--' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-2">
                      <span className="text-foreground-muted">{item.label}:</span>
                      <span className="text-foreground-base text-right font-medium">
                        {item.value}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">Loại hình:</span>
                    <span className="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-400">
                      {staff.employmentType === 'PART_TIME' ? 'PART-TIME' : 'FULL-TIME'}
                    </span>
                  </div>
                </div>
              </FormSection>

              <FormSection title="Hợp đồng & Ca làm" icon={<Calendar size={15} />}>
                <div className="space-y-2.5 text-[13px]">
                  {[
                    { label: 'Ngày vào làm', value: formatDate(staff.joinDate) },
                    {
                      label: 'Giờ làm việc',
                      value: formatShiftTimeRange(staff.shiftStart, staff.shiftEnd),
                      bold: true,
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-2">
                      <span className="text-foreground-muted">{item.label}:</span>
                      <span
                        className={
                          item.bold
                            ? 'text-foreground-base whitespace-nowrap font-bold tabular-nums'
                            : 'text-foreground-base font-medium tabular-nums'
                        }
                      >
                        {item.value}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">Thâm niên:</span>
                    <span className="text-primary-600 dark:text-primary-400 font-semibold">
                      {getTenure(staff.joinDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">Lương cơ bản:</span>
                    <span className="text-primary-600 dark:text-primary-400 font-bold tabular-nums">
                      {staff.baseSalary ? formatCurrency(staff.baseSalary) : '--'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">% Thưởng Spa:</span>
                    <span className="text-foreground-base font-bold tabular-nums">
                      {staff.spaCommissionRate ? `${staff.spaCommissionRate}%` : '--%'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">Ngân hàng:</span>
                    <span className="text-foreground-base font-medium">
                      {staff.salaryBankName || '--'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-foreground-muted">STK nhận lương:</span>
                    <span className="text-foreground-base font-mono font-medium tabular-nums">
                      {staff.salaryBankAccount || '--'}
                    </span>
                  </div>
                </div>
              </FormSection>

              {performanceChartData.length > 0 ? (
                <div className="md:col-span-2">
                  <PerformanceChart data={performanceChartData} />
                </div>
              ) : null}
            </FormGrid>
          ) : activeTab === 'DOCS' ? (
            <StaffDocumentsTab
              userId={staff.id}
              isSelfProfile={isSelfProfile}
              canManageDocuments={canUpdateStaff}
            />
          ) : activeTab === 'HISTORY' ? (
            <StaffHistoryTab userId={staff.id} isSelfProfile={isSelfProfile} />
          ) : (
            <FormSection>
              <div className="text-foreground-muted flex flex-col items-center justify-center py-10">
                <Activity size={40} className="mb-3 opacity-35" />
                <p className="text-sm">Tính năng đang được phát triển.</p>
              </div>
            </FormSection>
          )}
        </div>
      </FormWorkspace>

      {/* Modals */}
      {showUpdateModal ? (
        <StaffFormModal
          isOpen={showUpdateModal}
          onClose={() => setShowUpdateModal(false)}
          initialData={staff}
          roles={roles}
          branches={branches}
          onSave={async (data) => {
            await staffApi.update(staff.id, data as UpdateStaffDto);
            setShowUpdateModal(false);
            void loadStaff();
          }}
        />
      ) : null}

      {showSelfProfileModal ? (
        <SelfProfileModal
          isOpen={showSelfProfileModal}
          staff={staff}
          onClose={() => setShowSelfProfileModal(false)}
          onSave={async (data) => {
            await staffApi.updateSelf(data);
            setShowSelfProfileModal(false);
            void loadStaff();
          }}
        />
      ) : null}

      {showPasswordModal ? (
        <ChangePasswordModal
          staffId={staff.id}
          selfUpdate={isSelfProfile}
          onClose={() => setShowPasswordModal(false)}
          onSuccess={() => {
            setShowPasswordModal(false);
            void loadStaff();
          }}
        />
      ) : null}

      {showStatusModal ? (
        <UpdateStatusModal
          staff={staff}
          onClose={() => setShowStatusModal(false)}
          onSuccess={() => {
            setShowStatusModal(false);
            void loadStaff();
          }}
        />
      ) : null}

      <AppDialog
        open={Boolean(previewImage)}
        onOpenChange={(open) => {
          if (!open) setPreviewImage(null);
        }}
        title={staff.fullName}
        description="Ảnh đại diện nhân viên"
        maxWidth="xl"
        footer={
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className={uiButtonSecondaryClass}
          >
            Đóng
          </button>
        }
      >
        {previewImage ? (
          <div className="flex justify-center">
            <Image
              src={previewImage}
              alt={staff.fullName}
              className="max-h-[70vh] w-auto rounded-xl object-contain"
              width={600}
              height={600}
              unoptimized
            />
          </div>
        ) : null}
      </AppDialog>
    </div>
  );
}
