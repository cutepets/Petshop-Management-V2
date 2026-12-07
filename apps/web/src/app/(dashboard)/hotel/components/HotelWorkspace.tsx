'use client';

import { useEffect, useRef, useState, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { LayoutGrid, List, Tag } from 'lucide-react';
import {
  DataListFilterPanel,
  DataListShell,
  DataListToolbar,
  filterSelectClass,
  toolbarSelectClass,
} from '@petshop/ui/data-list';
import { HotelQuickPreviewTool } from '@/components/hotel-quick-preview/HotelQuickPreviewTool';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { useAuthorization } from '@/hooks/useAuthorization';
import CageGrid from './CageGrid';

const ServicePricingWorkspace = dynamic(
  () =>
    import('@/components/service-pricing/ServicePricingWorkspace').then((mod) => ({
      default: mod.ServicePricingWorkspace,
    })),
  {
    ssr: false,
    loading: () => (
      <div className="text-foreground-muted p-4 text-sm">Đang tải bảng giá Hotel...</div>
    ),
  },
);

const StayList = dynamic(() => import('./StayList'), {
  ssr: false,
  loading: () => (
    <div className="text-foreground-muted p-4 text-sm">Đang tải danh sách lưu trú...</div>
  ),
});

type ViewMode = 'kanban' | 'list' | 'pricing';

const HOTEL_WORKSPACE_TABS: PageTabItem[] = [
  { id: 'kanban', label: 'Sơ đồ', icon: LayoutGrid },
  { id: 'list', label: 'Danh sách', icon: List },
  { id: 'pricing', label: 'Bảng giá Hotel', icon: Tag },
];

function HotelWorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hasPermission, isLoading: isAuthLoading } = useAuthorization();
  const [viewMode, setViewMode] = useState<ViewMode>('kanban');
  const [boardSearch, setBoardSearch] = useState('');
  const [boardStatus, setBoardStatus] = useState('');
  const [showBookedPanel, setShowBookedPanel] = useState(true);
  const [showCheckedOutPanel, setShowCheckedOutPanel] = useState(true);
  const canReadHotel = hasPermission('hotel.read');
  const initialSearch = searchParams.get('search')?.trim() ?? '';
  const focusStayId = searchParams.get('stayId');

  useEffect(() => {
    if (isAuthLoading) return;
    if (!canReadHotel) {
      router.replace('/dashboard');
    }
  }, [canReadHotel, isAuthLoading, router]);

  useEffect(() => {
    const handleOpenSettings = () => setViewMode('pricing');
    const handleCloseSettings = () => setViewMode('kanban');
    window.addEventListener('openHotelSettings', handleOpenSettings);
    window.addEventListener('closeHotelSettings', handleCloseSettings);
    return () => {
      window.removeEventListener('openHotelSettings', handleOpenSettings);
      window.removeEventListener('closeHotelSettings', handleCloseSettings);
    };
  }, []);

  const wasDeepLinkedRef = useRef(false);

  useEffect(() => {
    if (initialSearch || focusStayId) {
      wasDeepLinkedRef.current = true;
      setViewMode('list');
    } else if (wasDeepLinkedRef.current) {
      // Return to kanban when deep-link params are cleared (e.g. dialog closed)
      wasDeepLinkedRef.current = false;
      setViewMode('kanban');
    }
  }, [focusStayId, initialSearch]);

  if (isAuthLoading) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  if (!canReadHotel) {
    return (
      <div className="text-foreground-muted flex h-64 items-center justify-center">
        Đang chuyển hướng...
      </div>
    );
  }

  return (
    <DataListShell className="min-h-0 min-w-0">
      <PageTabs
        tabs={HOTEL_WORKSPACE_TABS}
        activeTab={viewMode}
        onChange={(tabId) => setViewMode(tabId as ViewMode)}
        sticky={false}
        fluid
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5">
        {/* Content Area */}
        {viewMode === 'pricing' ? (
          <div className="custom-scrollbar flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
            <ServicePricingWorkspace mode="HOTEL" />
          </div>
        ) : viewMode === 'kanban' ? (
          <>
            <DataListToolbar
              searchValue={boardSearch}
              onSearchChange={setBoardSearch}
              searchPlaceholder="Tìm thú cưng, mã lưu trú..."
              showFilterToggle={true}
              showColumnToggle={true}
              filterSlot={
                <select
                  className={toolbarSelectClass}
                  value={boardStatus}
                  onChange={(event) => setBoardStatus(event.target.value)}
                >
                  <option value="">Trạng thái (Tất cả)</option>
                  <option value="BOOKED">Đã đặt</option>
                  <option value="CHECKED_IN">Đang ở</option>
                  <option value="CHECKED_OUT">Đã trả</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              }
              columnPanelContent={
                <div className="border-border bg-background-secondary w-64 rounded-xl border p-3 shadow-xl">
                  <div className="text-foreground-muted mb-2.5 text-xs font-bold uppercase tracking-wider">
                    Cột sơ đồ
                  </div>
                  <label className="text-foreground-base hover:bg-background-tertiary flex items-center gap-3 rounded-lg px-2 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={showBookedPanel}
                      onChange={(event) => setShowBookedPanel(event.target.checked)}
                      className="accent-primary-500 h-4 w-4"
                    />
                    Đặt lịch
                  </label>
                  <label className="text-foreground-base hover:bg-background-tertiary flex items-center gap-3 rounded-lg px-2 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={showCheckedOutPanel}
                      onChange={(event) => setShowCheckedOutPanel(event.target.checked)}
                      className="accent-primary-500 h-4 w-4"
                    />
                    Đã trả hôm nay
                  </label>
                </div>
              }
              extraActions={
                <div className="flex flex-wrap items-center gap-2">
                  <HotelQuickPreviewTool triggerClassName="bg-background-secondary text-foreground hover:bg-background-tertiary" />
                </div>
              }
            />
            <DataListFilterPanel
              onClearAll={() => {
                setBoardSearch('');
                setBoardStatus('');
              }}
            >
              <label className="space-y-2">
                <span className="text-foreground-muted text-sm">Trạng thái lưu trú</span>
                <select
                  value={boardStatus}
                  onChange={(event) => setBoardStatus(event.target.value)}
                  className={filterSelectClass}
                >
                  <option value="">Tất cả</option>
                  <option value="BOOKED">Đã đặt</option>
                  <option value="CHECKED_IN">Đang ở</option>
                  <option value="CHECKED_OUT">Đã trả</option>
                  <option value="CANCELLED">Đã hủy</option>
                </select>
              </label>
            </DataListFilterPanel>
            <div className="border-border bg-background-secondary flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto rounded-xl border">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col p-3 sm:p-4">
                <CageGrid
                  search={boardSearch}
                  statusFilter={boardStatus}
                  showBookedPanel={showBookedPanel}
                  showCheckedOutPanel={showCheckedOutPanel}
                />
              </div>
            </div>
          </>
        ) : (
          <StayList
            initialSearch={initialSearch}
            focusStayId={focusStayId ?? undefined}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />
        )}
      </div>
    </DataListShell>
  );
}

export default function HotelWorkspace() {
  return (
    <Suspense fallback={<div className="p-4">Đang tải...</div>}>
      <HotelWorkspaceContent />
    </Suspense>
  );
}
