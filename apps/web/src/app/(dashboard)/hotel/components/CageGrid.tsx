'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { hotelApi, HotelStay } from '@/lib/api/hotel.api';
import { useState, useCallback, useMemo } from 'react';
import { useAuthorization } from '@/hooks/useAuthorization';
import { useAuthStore } from '@/stores/auth.store';
import { isToday } from 'date-fns';
import { toast } from 'sonner';

const CheckInDialog = dynamic(() => import('./CheckInDialog'), { ssr: false });
const StayDetailsDialog = dynamic(() => import('./StayDetailsDialog'), { ssr: false });

// ---- Utility helpers ----

const formatCurrencyShort = (value: number | null | undefined): string => {
  if (value == null || value === 0) return '—';
  if (value >= 1_000_000)
    return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}tr`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
};

const getDaysInfo = (stay: HotelStay): { label: string; remaining: number } => {
  const checkIn = new Date(stay.checkedInAt ?? stay.checkIn);
  const estimatedOut = stay.estimatedCheckOut ? new Date(stay.estimatedCheckOut) : null;
  const endedAt = stay.checkOutActual ? new Date(stay.checkOutActual) : new Date();
  const elapsedMs = Math.max(0, endedAt.getTime() - checkIn.getTime());
  const elapsedDays = Math.max(1, Math.ceil(elapsedMs / (1000 * 60 * 60 * 24)));
  const plannedDays = estimatedOut
    ? Math.max(1, (estimatedOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24))
    : elapsedDays;
  const remaining = Math.max(0, Math.ceil(plannedDays) - Math.ceil(elapsedDays));

  return { label: `${elapsedDays}N`, remaining };
};

const getPetWeightLabel = (stay: HotelStay): string | null => {
  const weight = stay.pet?.weight ?? stay.weightAtBooking ?? null;
  if (weight == null || Number.isNaN(Number(weight))) return null;
  return `${Number(weight).toString().replace('.', ',')}kg`;
};

const getOwnerPhone = (stay: HotelStay): string => {
  return (
    stay.customer?.representativePhone ||
    stay.customer?.phone ||
    stay.pet?.customer?.representativePhone ||
    stay.pet?.customer?.phone ||
    stay.secondaryPhone ||
    '---'
  );
};

const getStayLabel = (stay: HotelStay): string | null => {
  return stay.stayCode || null;
};

const isStayCheckedOutToday = (stay: HotelStay): boolean => {
  if (stay.status !== 'CHECKED_OUT') return false;
  if (!stay.checkOutActual) return false;
  return isToday(new Date(stay.checkOutActual));
};

// ---- Drag data types ----

interface BookedDragData {
  type: 'booked';
  stayId: string;
}

interface SlotDragData {
  type: 'slot';
  slotIndex: number;
}

type DragData = BookedDragData | SlotDragData;

// ---- Small pet card for booked / checked-out panels ----

function SmallPetCard({
  stay,
  draggable,
  onDragStart,
  onClick,
  variant = 'booked',
}: {
  stay: HotelStay;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent, data: DragData) => void;
  onClick?: () => void;
  variant?: 'booked' | 'checkedout';
}) {
  const daysInfo = getDaysInfo(stay);
  const isBooked = variant === 'booked';
  const ownerPhone = getOwnerPhone(stay);
  const petWeight = getPetWeightLabel(stay);
  const stayLabel = getStayLabel(stay);

  return (
    <div
      draggable={draggable}
      onDragStart={
        draggable && onDragStart
          ? (e) => onDragStart(e, { type: 'booked', stayId: stay.id })
          : undefined
      }
      onClick={onClick}
      className={`group relative flex flex-col items-center rounded-xl border p-2 transition-all ${
        isBooked
          ? 'border-border bg-background-base hover:border-primary-500/40 cursor-grab hover:shadow-md active:cursor-grabbing'
          : 'cursor-default border-emerald-500/20 bg-emerald-500/5'
      }`}
    >
      {isBooked && (
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="absolute -right-1 -top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-gray-600 text-[10px] text-white opacity-0 transition-opacity hover:bg-gray-500 group-hover:opacity-100"
        >
          ×
        </button>
      )}

      <span className="absolute right-1 top-1 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-bold text-gray-900">
        {formatCurrencyShort(stay.totalPrice)}
      </span>

      {stayLabel ? (
        <p className="text-foreground mb-1 mt-5 max-w-full truncate text-center text-[10px] font-black uppercase tracking-[0.08em]">
          {stayLabel}
        </p>
      ) : (
        <div className="mt-5" />
      )}

      <div className="mb-1.5 flex items-center gap-2">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-sm font-black uppercase text-slate-500">
          {stay.petName?.charAt(0) || 'P'}
        </div>
        <div className="min-w-0 text-left">
          <p className="text-foreground truncate text-[11px] font-bold">{stay.petName || '---'}</p>
          {petWeight ? (
            <span className="mt-0.5 inline-flex rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-600">
              {petWeight}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-foreground-muted max-w-full truncate text-[9px] font-medium">
        {ownerPhone}
      </p>

      {isBooked && (
        <p className="mt-0.5 text-[9px] font-semibold text-blue-500">{daysInfo.label}</p>
      )}

      {!isBooked && (
        <div className="mt-1 flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span className="text-[9px] font-semibold text-emerald-600">Đã trả</span>
        </div>
      )}
    </div>
  );
}

// ---- Cage cell in main grid ----

function CageCell({
  slotIndex,
  stay,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  isDragTarget,
  isDragging,
  onClick,
}: {
  slotIndex: number;
  stay?: HotelStay;
  onDragStart?: (e: React.DragEvent, data: DragData) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  isDragTarget?: boolean;
  isDragging?: boolean;
  onClick?: () => void;
}) {
  const isOccupied = !!stay;
  const daysInfo = stay ? getDaysInfo(stay) : null;
  const stayLabel = stay ? getStayLabel(stay) : null;
  const ownerPhone = stay ? getOwnerPhone(stay) : '---';
  const petWeight = stay ? getPetWeightLabel(stay) : null;

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={!isOccupied ? onClick : undefined}
      className={`relative aspect-square rounded-2xl border-2 transition-all duration-150 ${
        isDragTarget
          ? 'border-primary-500 bg-primary-500/10 shadow-primary-500/20 scale-[1.03] shadow-lg'
          : isDragging
            ? 'scale-90 opacity-30'
            : isOccupied
              ? 'border-border hover:border-primary-500/30 hover:shadow-md'
              : 'border-border/40 hover:border-primary-500/30 hover:bg-primary-500/5 border-dashed'
      }`}
    >
      {isOccupied && stay ? (
        <button
          type="button"
          draggable
          onDragStart={(e) => onDragStart?.(e, { type: 'slot', slotIndex })}
          onClick={onClick}
          className="bg-background-base flex h-full w-full cursor-grab flex-col rounded-xl p-2 text-center hover:shadow-lg active:cursor-grabbing"
        >
          {daysInfo && (
            <span className="absolute left-2 top-2 text-xs font-black text-blue-500">
              {daysInfo.label}
            </span>
          )}

          <span className="absolute right-2 top-2 rounded bg-amber-400 px-2 py-0.5 text-[9px] font-bold text-gray-900">
            {formatCurrencyShort(stay.totalPrice)}
          </span>

          {stayLabel ? (
            <p className="text-foreground mt-6 max-w-full truncate px-1 text-center text-[11px] font-black uppercase tracking-[0.08em]">
              {stayLabel}
            </p>
          ) : (
            <div className="mt-6 h-[16px]" />
          )}

          <div className="mt-2 flex flex-1 flex-col justify-center">
            <div className="flex items-center gap-2">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-base font-black uppercase text-slate-500">
                {stay.petName?.charAt(0) || 'P'}
              </div>
              <div className="min-w-0 text-left">
                <p className="text-foreground truncate text-sm font-bold">
                  {stay.petName || '---'}
                </p>
                {petWeight ? (
                  <span className="mt-1 inline-flex rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-600">
                    {petWeight}
                  </span>
                ) : null}
              </div>
            </div>

            <p className="text-foreground-muted mt-3 truncate text-left text-[11px] font-medium">
              {ownerPhone}
            </p>
          </div>
        </button>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center rounded-xl p-2 text-center">
          <span className="text-foreground-muted/30 text-lg">+</span>
        </div>
      )}
    </div>
  );
}

const GRID_SIZE = 50;
const SLOTS = Array.from({ length: GRID_SIZE }, (_, i) => i);

// ---- Main component ----

interface CageGridProps {
  search?: string;
  statusFilter?: string;
  showBookedPanel?: boolean;
  showCheckedOutPanel?: boolean;
}

function matchesStaySearch(stay: HotelStay, rawSearch: string) {
  const search = rawSearch.trim().toLowerCase();
  if (!search) return true;

  return [
    stay.pet?.name,
    stay.petName,
    stay.id,
    stay.stayCode,
    stay.customer?.phone,
    stay.customer?.fullName,
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(search));
}

export default function CageGrid({
  search = '',
  statusFilter = '',
  showBookedPanel = true,
  showCheckedOutPanel = true,
}: CageGridProps) {
  const queryClient = useQueryClient();
  const { hasAnyPermission } = useAuthorization();
  const activeBranchId = useAuthStore((s) => s.activeBranchId);

  const [draggedData, setDraggedData] = useState<DragData | null>(null);
  const [dragOverSlotIndex, setDragOverSlotIndex] = useState<number | null>(null);
  const [dragOverCenter, setDragOverCenter] = useState(false);

  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedStay, setSelectedStay] = useState<HotelStay | null>(null);
  const [isStayDetailsOpen, setIsStayDetailsOpen] = useState(false);
  const [isCheckInDialogOpen, setIsCheckInDialogOpen] = useState(false);

  const canCheckIn = hasAnyPermission(['hotel.create', 'hotel.checkin']);

  const { data: stays = [], isLoading: staysLoading } = useQuery({
    queryKey: ['stays', activeBranchId],
    queryFn: hotelApi.getStays,
  });

  const { bookedStays, boardingStays, checkedOutToday } = useMemo(() => {
    const booked: HotelStay[] = [];
    const boarding: HotelStay[] = [];
    const checkedOut: HotelStay[] = [];

    for (const stay of stays) {
      if (activeBranchId && stay.branchId && stay.branchId !== activeBranchId) continue;
      if (statusFilter && stay.status !== statusFilter) continue;
      if (!matchesStaySearch(stay, search)) continue;

      if (stay.status === 'BOOKED') {
        booked.push(stay);
      } else if (stay.status === 'CHECKED_IN') {
        boarding.push(stay);
      } else if (isStayCheckedOutToday(stay)) {
        checkedOut.push(stay);
      }
    }

    return { bookedStays: booked, boardingStays: boarding, checkedOutToday: checkedOut };
  }, [stays, activeBranchId, search, statusFilter]);

  const slotStayMap = useMemo(() => {
    const map = new Map<number, HotelStay>();
    const unassigned: HotelStay[] = [];

    for (const stay of boardingStays) {
      if (stay.slotIndex != null) {
        map.set(stay.slotIndex, stay);
      } else {
        unassigned.push(stay);
      }
    }

    for (const stay of unassigned) {
      const emptySlot = SLOTS.find((i) => !map.has(i));
      if (emptySlot !== undefined) map.set(emptySlot, stay);
    }

    return map;
  }, [boardingStays]);

  const isLoading = staysLoading;

  const updateStayMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => hotelApi.updateStay(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stays'] });
    },
  });

  const handleDragStart = useCallback((e: React.DragEvent, data: DragData) => {
    setDraggedData(data);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/json', JSON.stringify(data));
  }, []);

  const handleSlotDragOver = useCallback((e: React.DragEvent, slotIndex: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverSlotIndex(slotIndex);
  }, []);

  const handleSlotDragLeave = useCallback(() => {
    setDragOverSlotIndex(null);
  }, []);

  const handleCenterDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverCenter(true);
  }, []);

  const handleCenterDragLeave = useCallback(() => {
    setDragOverCenter(false);
  }, []);

  const handleSlotDrop = useCallback(
    (e: React.DragEvent, targetSlotIndex: number) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverSlotIndex(null);
      setDragOverCenter(false);

      if (!draggedData) return;

      if (draggedData.type === 'booked') {
        const bookedStay = bookedStays.find((s) => s.id === draggedData.stayId);
        if (!bookedStay) return;
        if (slotStayMap.has(targetSlotIndex)) {
          toast.error('Chuồng đang có lưu trú, không thể check-in vào ô này');
          setDraggedData(null);
          return;
        }

        setSelectedSlot(targetSlotIndex);
        setSelectedStay(bookedStay);
        setIsCheckInDialogOpen(true);
      } else if (draggedData.type === 'slot') {
        const sourceStay = slotStayMap.get(draggedData.slotIndex);
        if (sourceStay && !slotStayMap.has(targetSlotIndex)) {
          updateStayMutation.mutate({ id: sourceStay.id, data: { slotIndex: targetSlotIndex } });
        } else if (sourceStay) {
          toast.error('Chuồng đang có lưu trú, không thể chuyển vào ô này');
        }
      }

      setDraggedData(null);
    },
    [draggedData, bookedStays, slotStayMap, updateStayMutation],
  );

  const handleSlotClick = useCallback(
    (slotIndex: number) => {
      setSelectedSlot(slotIndex);
      const stay = slotStayMap.get(slotIndex);
      if (stay) {
        setSelectedStay(stay);
        setIsStayDetailsOpen(true);
      }
    },
    [slotStayMap],
  );

  if (isLoading) {
    return (
      <div className="text-foreground-muted flex h-full items-center justify-center">
        Đang tải dữ liệu...
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-col gap-3 md:flex-row">
      <aside
        className={`${showBookedPanel ? 'flex' : 'hidden'} border-border bg-background-base w-full shrink-0 flex-col rounded-xl border md:w-36`}
      >
        <div className="border-border/50 flex items-center justify-between border-b px-3 py-2">
          <h3 className="text-foreground-muted text-xs font-bold uppercase tracking-wider">
            Đặt lịch
          </h3>
          <span className="rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-blue-500">
            {bookedStays.length}
          </span>
        </div>
        <div className="custom-scrollbar flex flex-row gap-2 overflow-x-auto p-2 md:flex-1 md:flex-col md:overflow-y-auto md:overflow-x-hidden">
          {bookedStays.map((stay) => (
            <div key={stay.id} className="w-32 shrink-0 md:w-full">
              <SmallPetCard
                stay={stay}
                draggable={canCheckIn}
                onDragStart={handleDragStart}
                onClick={() => {
                  setSelectedSlot(null);
                  setSelectedStay(stay);
                  setIsStayDetailsOpen(true);
                }}
                variant="booked"
              />
            </div>
          ))}
          {bookedStays.length === 0 && (
            <p className="text-foreground-muted/50 w-full py-4 text-center text-[10px] md:py-8">
              Không có đặt lịch nào
            </p>
          )}
        </div>
      </aside>

      <main
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        onDragOver={handleCenterDragOver}
        onDragLeave={handleCenterDragLeave}
        onDrop={(e) => {
          e.preventDefault();
          setDragOverCenter(false);
          if (draggedData?.type === 'booked') {
            const emptySlot = SLOTS.find((i) => !slotStayMap.has(i));
            if (emptySlot !== undefined) {
              setSelectedSlot(emptySlot);
              const bookedStay = bookedStays.find((s) => s.id === draggedData.stayId);
              if (bookedStay) setSelectedStay(bookedStay);
              setIsCheckInDialogOpen(true);
            } else {
              toast.error('Không còn chuồng trống để check-in');
            }
          }
          setDraggedData(null);
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-foreground text-sm font-black uppercase tracking-wider">Trông giữ</h2>
          <div className="flex items-center gap-3">
            <span className="text-foreground-muted text-xs tabular-nums">
              {boardingStays.length}/{SLOTS.length}
            </span>
          </div>
        </div>

        <div className="custom-scrollbar w-full max-w-full flex-1 overflow-y-auto">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 2xl:grid-cols-10">
            {SLOTS.map((slotIndex) => {
              const stay = slotStayMap.get(slotIndex);
              const isDragTarget =
                dragOverSlotIndex === slotIndex &&
                draggedData?.type === 'slot' &&
                draggedData.slotIndex !== slotIndex;
              const isDragging =
                draggedData?.type === 'slot' && draggedData.slotIndex === slotIndex;

              return (
                <CageCell
                  key={slotIndex}
                  slotIndex={slotIndex}
                  stay={stay}
                  onDragStart={handleDragStart}
                  onDragOver={(e) => handleSlotDragOver(e, slotIndex)}
                  onDragLeave={handleSlotDragLeave}
                  onDrop={(e) => handleSlotDrop(e, slotIndex)}
                  isDragTarget={isDragTarget}
                  isDragging={isDragging}
                  onClick={() => handleSlotClick(slotIndex)}
                />
              );
            })}
          </div>
        </div>
      </main>

      <aside
        className={`${showCheckedOutPanel ? 'flex' : 'hidden'} w-full shrink-0 flex-col rounded-xl border border-emerald-500/20 bg-emerald-500/10 md:w-36`}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (draggedData?.type === 'slot') {
            const stay = boardingStays.find((s) => s.slotIndex === draggedData.slotIndex);
            if (stay) {
              setSelectedStay(stay);
              setIsStayDetailsOpen(true);
            }
          }
        }}
      >
        <div className="flex items-center justify-between border-b border-emerald-500/20 px-3 py-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600">Đã trả</h3>
            <p className="text-[9px] text-emerald-500/70">Hôm nay</p>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-600">
            {checkedOutToday.length}
          </span>
        </div>
        <div className="custom-scrollbar flex flex-row gap-2 overflow-x-auto p-2 md:flex-1 md:flex-col md:overflow-y-auto md:overflow-x-hidden">
          {checkedOutToday.map((stay) => (
            <div key={stay.id} className="w-32 shrink-0 md:w-full">
              <SmallPetCard stay={stay} variant="checkedout" />
            </div>
          ))}
          {checkedOutToday.length === 0 && (
            <p className="w-full py-4 text-center text-[10px] text-emerald-600/50 md:py-8">
              Chưa có thú nào trả
            </p>
          )}
        </div>
      </aside>

      {isStayDetailsOpen ? (
        <StayDetailsDialog
          stay={selectedStay}
          actionSlotIndex={selectedSlot}
          isOpen={isStayDetailsOpen}
          onClose={() => {
            setIsStayDetailsOpen(false);
            setSelectedSlot(null);
            setSelectedStay(null);
          }}
        />
      ) : null}
      {isCheckInDialogOpen ? (
        <CheckInDialog
          slotIndex={selectedSlot}
          bookedStay={selectedStay?.status === 'BOOKED' ? selectedStay : null}
          isOpen={isCheckInDialogOpen}
          onClose={() => {
            setIsCheckInDialogOpen(false);
            setSelectedSlot(null);
            setSelectedStay(null);
          }}
        />
      ) : null}
    </div>
  );
}
