'use client';

import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Clock3,
  Hotel,
  Info,
  Loader2,
  PawPrint,
  Pencil,
  Plus,
  Scale,
  Scissors,
  Sparkles,
  Syringe,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { petApi } from '@/lib/api/pet.api';
import { pricingApi } from '@/lib/api/pricing.api';
import type { PetProfile } from '@petshop/shared';
import { usePetPricingSuggestions } from '@/app/(dashboard)/pos/_hooks/use-pos-queries';
import {
  buildServiceImageMap,
  resolveCartServiceImage,
} from '@/app/(dashboard)/orders/_components/order/service-image.utils';
import { usePosStore } from '@/stores/pos.store';
import { AppDialog } from '@/components/ui/app-dialog';
import { PageTabs, type PageTabItem } from '@/components/ui/page-tabs';
import { EmptyState } from '@/components/ui/dense-data-table';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';
import { cn } from '@/lib/utils';

const PetFormModal = dynamic(
  () => import('@/app/(dashboard)/pets/_components/pet-form-modal').then((mod) => mod.PetFormModal),
  { ssr: false },
);

const QuickVaccinationModal = dynamic(
  () => import('./QuickVaccinationModal').then((mod) => mod.QuickVaccinationModal),
  { ssr: false },
);

type PetProfileTab = 'suggestions' | 'vaccines' | 'services' | 'updates';

const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + 'đ';

const fmtDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : 'Chưa có';

const getAgeLabel = (dateOfBirth?: string | null) => {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  let days = now.getDate() - dob.getDate();

  if (days < 0) {
    months -= 1;
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  }

  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years > 0) return `${years} tuổi ${months} tháng`;
  if (months > 0) return `${months} tháng`;
  return `${Math.max(days, 0)} ngày`;
};

function PetStatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  actionText,
  onClick,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: React.ReactNode;
  sub?: string | null;
  tone: 'blue' | 'amber' | 'green';
  actionText?: string;
  onClick?: () => void;
}) {
  const toneClass =
    tone === 'blue'
      ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400'
      : tone === 'green'
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400';

  return (
    <div className="border-border bg-background-base hover:border-primary-500/40 group relative rounded-xl border p-3 transition-colors">
      <div className="flex items-center gap-2.5">
        <div
          className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', toneClass)}
        >
          <Icon size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
            {label}
          </p>
          <div className="text-foreground-base mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 truncate text-[13.5px] font-bold">
            {value}
          </div>
          {sub ? <p className="text-foreground-muted mt-0.5 truncate text-[11px]">{sub}</p> : null}
        </div>
      </div>
      {actionText && onClick ? (
        <button
          type="button"
          onClick={onClick}
          title={actionText}
          className="border-border bg-background-secondary text-foreground-muted hover:border-primary-500 hover:text-primary-600 absolute right-2.5 top-2.5 flex items-center justify-center rounded-md border p-1 opacity-0 transition-opacity group-hover:opacity-100"
        >
          <Pencil size={11} />
        </button>
      ) : null}
    </div>
  );
}

export interface UnifiedPetProfileProps {
  isOpen: boolean;
  petId?: string | null;
  ownerName?: string;
  onClose: () => void;
  onSelectService?: (service: any, petId: string, petName?: string) => void;
  cartItemsOverride?: any[];
  hideSuggestions?: boolean;
  mode?: 'pos' | 'crm';
}

export function UnifiedPetProfile({
  isOpen,
  petId,
  ownerName,
  onClose,
  onSelectService,
  cartItemsOverride,
  hideSuggestions = false,
  mode = 'crm',
}: UnifiedPetProfileProps) {
  const [activeTab, setActiveTab] = useState<PetProfileTab>(
    hideSuggestions ? 'services' : 'suggestions',
  );
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [vacModalOpen, setVacModalOpen] = useState(false);
  const [editingVaccination, setEditingVaccination] =
    useState<PetProfile['vaccinations'] extends Array<infer T> ? T | null : null>(null);
  const [isSavingWeight, setIsSavingWeight] = useState(false);
  const [isEditingWeight, setIsEditingWeight] = useState(false);
  const [weightValue, setWeightValue] = useState('');
  const [isSavingBookPhotos, setIsSavingBookPhotos] = useState(false);
  const [activeVaccinationBookPhoto, setActiveVaccinationBookPhoto] = useState<string | null>(null);
  const vaccinationBookInputRef = useRef<HTMLInputElement | null>(null);

  const petQuery = useQuery({
    queryKey: ['pet', petId],
    queryFn: () => petApi.getPet(petId!),
    enabled: isOpen && Boolean(petId),
    staleTime: 30_000,
  });

  const activeServicesQuery = useQuery({
    queryKey: ['pet', petId, 'active-services'],
    queryFn: () => petApi.getActivePetServices(petId!),
    enabled: isOpen && Boolean(petId),
  });

  const posActiveTab = usePosStore((state) => state.tabs.find((t) => t.id === state.activeTabId));
  const cartItems = cartItemsOverride ?? (mode === 'pos' ? (posActiveTab?.cart ?? []) : []);

  const getCartMatchesCount = (service: any) =>
    cartItems.filter(
      (item) =>
        item.petId === petId &&
        (item.serviceId === service.id ||
          (item.sku && service.sku && item.sku === service.sku) ||
          (item.description === service.name &&
            ((item.type === 'grooming' && service.suggestionKind === 'SPA') ||
              (item.type === 'hotel' && service.suggestionKind === 'HOTEL') ||
              item.type === 'service'))),
    ).length;

  const pet = petQuery.data as PetProfile | undefined;
  const pricingSuggestionsQuery = usePetPricingSuggestions(pet);
  const serviceImagesQuery = useQuery({
    queryKey: ['pricing', 'spa-service-images'],
    queryFn: () => pricingApi.getSpaServiceImages(),
    enabled: isOpen && !hideSuggestions,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const serviceImageMap = useMemo(
    () =>
      buildServiceImageMap(Array.isArray(serviceImagesQuery.data) ? serviceImagesQuery.data : []),
    [serviceImagesQuery.data],
  );
  const avatarUrl =
    pet?.avatar && !String(pet.avatar).startsWith('data:')
      ? String(pet.avatar).startsWith('http')
        ? String(pet.avatar)
        : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}${pet.avatar}`
      : pet?.avatar;
  const hasWeight = Number.isFinite(Number(pet?.weight));
  const ageLabel = getAgeLabel(pet?.dateOfBirth);
  const lastVaccination = pet?.vaccinations?.[0];
  const vaccinationBookPhotos = pet?.vaccinationBookPhotos ?? [];
  const weightLogs = pet?.weightLogs ?? [];
  const petTimeline = pet?.timeline ?? [];

  const serviceHistory = useMemo(() => {
    const history: Array<{
      id: string;
      label: string;
      type: 'SPA' | 'HOTEL';
      date: string;
      status?: string;
      note?: string;
    }> = [];

    for (const session of pet?.groomingSessions ?? []) {
      history.push({
        id: session.id,
        label: session.sessionCode ?? 'Grooming',
        type: 'SPA',
        date: session.startTime ?? session.createdAt,
        status: session.status ?? undefined,
        note: session.notes ?? undefined,
      });
    }

    for (const stay of pet?.hotelStays ?? []) {
      history.push({
        id: stay.id,
        label: stay.stayCode ?? 'Hotel',
        type: 'HOTEL',
        date: stay.checkIn,
        status: stay.status ?? undefined,
        note: stay.lineType ?? undefined,
      });
    }

    return history.sort(
      (left, right) => new Date(right.date).getTime() - new Date(left.date).getTime(),
    );
  }, [pet]);

  const allSuggestedServices = pricingSuggestionsQuery.data ?? [];
  const isOtherSuggestedService = (service: any) =>
    service.suggestionGroup === 'OTHER' ||
    service.serviceRole === 'EXTRA' ||
    service.isSpaExtraService === true;
  const isInCart = (service: any) => getCartMatchesCount(service) > 0;
  const canSelectSuggestedService = (service: any) =>
    Boolean(onSelectService) && (!isInCart(service) || isOtherSuggestedService(service));
  const primarySuggestedServices = allSuggestedServices
    .filter((service: any) => !isOtherSuggestedService(service))
    .slice(0, 20);
  const otherSuggestedServices = allSuggestedServices.filter(isOtherSuggestedService);
  const suggestedServices = [...primarySuggestedServices, ...otherSuggestedServices];

  if (!isOpen || !petId) return null;

  const tabs: PageTabItem[] = [
    ...(hideSuggestions
      ? []
      : [{ id: 'suggestions', label: 'Gợi ý', badge: suggestedServices.length, icon: Sparkles }]),
    { id: 'services', label: 'Dịch vụ', badge: serviceHistory.length, icon: Clock3 },
    { id: 'vaccines', label: 'Tiêm phòng', badge: pet?.vaccinations?.length ?? 0, icon: Syringe },
    { id: 'updates', label: 'Lịch sử', badge: petTimeline.length, icon: Info },
  ];

  const handleUpdateWeight = async () => {
    if (!weightValue || Number(weightValue) <= 0) {
      setIsEditingWeight(false);
      return;
    }
    try {
      setIsSavingWeight(true);
      await petApi.addWeightLog(pet!.id, { weight: Number(weightValue) });
      petQuery.refetch();
      setIsEditingWeight(false);
    } catch (error) {
      console.error(error);
    } finally {
      setIsSavingWeight(false);
    }
  };

  const handleBookPhotoSelection = async (files: FileList | null) => {
    if (!pet?.id) return;
    const nextFiles = Array.from(files ?? []);

    if (nextFiles.length === 0) return;

    if (nextFiles.length > 3) {
      toast.error('Chỉ được chọn tối đa 3 ảnh sổ tiêm');
      if (vaccinationBookInputRef.current) vaccinationBookInputRef.current.value = '';
      return;
    }

    setIsSavingBookPhotos(true);
    try {
      await petApi.replaceVaccinationBookPhotos(pet.id, nextFiles);
      toast.success('Cập nhật ảnh sổ tiêm thành công');
      await petQuery.refetch();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật ảnh sổ tiêm');
    } finally {
      setIsSavingBookPhotos(false);
      if (vaccinationBookInputRef.current) vaccinationBookInputRef.current.value = '';
    }
  };

  const handleDeleteVaccinationBookPhoto = async (photoUrl: string) => {
    if (!pet?.id || isSavingBookPhotos) return;

    const nextPhotoUrls = vaccinationBookPhotos.filter((url) => url !== photoUrl);

    setIsSavingBookPhotos(true);
    try {
      await petApi.replaceVaccinationBookPhotoUrls(pet.id, nextPhotoUrls);
      if (activeVaccinationBookPhoto === photoUrl) {
        setActiveVaccinationBookPhoto(null);
      }
      toast.success('Đã xóa ảnh sổ tiêm');
      await petQuery.refetch();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Không thể xóa ảnh sổ tiêm');
    } finally {
      setIsSavingBookPhotos(false);
    }
  };

  const renderSuggestedServiceCard = (service: any) => {
    const serviceImage = resolveCartServiceImage(service, serviceImageMap);

    return (
      <div
        key={service.id}
        onClick={() =>
          canSelectSuggestedService(service) && onSelectService?.(service, pet!.id, pet!.name)
        }
        className={cn(
          'group relative flex items-stretch gap-3 rounded-xl border p-2.5 transition-colors',
          canSelectSuggestedService(service) && 'hover:border-primary-500/50 cursor-pointer',
          isInCart(service)
            ? 'border-primary-500 bg-primary-500/10 ring-primary-500/30 ring-1'
            : 'border-border bg-background-base hover:bg-background-tertiary/40',
        )}
      >
        {isInCart(service) ? (
          <div className="bg-primary-600 shadow-xs absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full">
            <Check size={12} className="text-white" />
          </div>
        ) : null}

        <div className="border-border bg-background-tertiary text-foreground-muted relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border">
          {serviceImage ? (
            <Image
              src={serviceImage}
              alt={service.name}
              className="h-full w-full object-cover"
              width={128}
              height={128}
              unoptimized
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {service.suggestionKind === 'HOTEL' ? <Hotel size={20} /> : <Scissors size={20} />}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 items-start justify-between gap-3 py-0.5 pr-1">
          <div className="flex min-w-0 flex-col justify-between gap-1.5">
            <span
              className={cn(
                'inline-flex w-fit rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider',
                service.suggestionKind === 'HOTEL'
                  ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400'
                  : service.suggestionKind === 'SPA'
                    ? 'bg-pink-500/10 text-pink-600 dark:text-pink-400'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
              )}
            >
              {service.suggestionKind}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                className={cn(
                  'text-foreground-base truncate text-[14px] font-bold transition-colors',
                  onSelectService &&
                    'group-hover:text-primary-600 dark:group-hover:text-primary-400',
                )}
              >
                {service.name}
              </h3>
              {service.weightBandLabel ? (
                <span className="text-foreground-muted text-[11.5px]">
                  · {service.weightBandLabel}
                </span>
              ) : (
                <span className="bg-background-tertiary text-foreground-muted inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold">
                  Giá cố định
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-foreground-base text-[15px] font-bold tabular-nums">
              {money(service.sellingPrice ?? service.price ?? 0)}
            </p>
            {service.duration ? (
              <p className="text-foreground-muted mt-0.5 text-[11px]">{service.duration} phút</p>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <AppDialog
        open={isOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onClose();
        }}
        title={
          <span>
            Hồ sơ Thú cưng{' '}
            <span className="text-foreground-muted font-normal">
              — {ownerName || pet?.customer?.fullName || 'Khách hàng'}
            </span>
          </span>
        }
        icon={
          <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-9 w-9 items-center justify-center rounded-xl">
            <PawPrint size={18} />
          </div>
        }
        maxWidth="3xl"
        contentClassName="max-w-5xl"
        footer={
          pet ? (
            <>
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className={uiButtonSecondaryClass}
              >
                <Pencil size={14} />
                Chỉnh sửa hồ sơ
              </button>
              <button type="button" onClick={onClose} className={uiButtonPrimaryClass}>
                Đóng
              </button>
            </>
          ) : undefined
        }
      >
        {petQuery.isLoading ? (
          <div className="text-foreground-muted flex min-h-[340px] flex-col items-center justify-center gap-2.5 text-sm">
            <Loader2 size={24} className="text-primary-600 animate-spin" />
            <span>Đang tải hồ sơ thú cưng...</span>
          </div>
        ) : petQuery.isError || !pet ? (
          <EmptyState
            icon={<PawPrint size={18} strokeWidth={1.75} />}
            title="Không tải được hồ sơ thú cưng"
            description="Vui lòng kiểm tra kết nối hoặc thử mở lại."
          />
        ) : (
          <div className="space-y-4">
            {/* Pet header & stat cards */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="border-border bg-background-base text-foreground-muted h-20 w-20 shrink-0 overflow-hidden rounded-xl border text-3xl font-black uppercase sm:h-24 sm:w-24">
                {pet.avatar ? (
                  <Image
                    src={avatarUrl ?? ''}
                    alt={pet.name ?? 'Pet'}
                    className="h-full w-full object-cover"
                    width={120}
                    height={120}
                    unoptimized
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center opacity-50">
                    {pet.name?.charAt(0)}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <h2 className="text-foreground-base text-xl font-bold tracking-tight">
                    {pet.name}
                  </h2>

                  {pet.temperament ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                      <span>{pet.temperament}</span>
                      <button
                        type="button"
                        onClick={() => setEditModalOpen(true)}
                        className="opacity-75 hover:opacity-100"
                        title="Cập nhật tính cách"
                      >
                        <Pencil size={10} />
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditModalOpen(true)}
                      className="border-border text-foreground-muted hover:border-primary-500 hover:text-primary-600 inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-0.5 text-[11px] transition-colors"
                      title="Thêm tính cách"
                    >
                      <span>Tính cách?</span>
                      <Pencil size={10} />
                    </button>
                  )}

                  <div className="text-foreground-muted flex flex-wrap items-center gap-1.5 text-[12.5px]">
                    <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                      {pet.species || 'PET'}
                    </span>
                    {pet.breed ? (
                      <span className="text-foreground-base font-semibold">{pet.breed}</span>
                    ) : null}
                    <span>·</span>
                    <span>
                      {pet.gender === 'MALE'
                        ? '♂ Đực'
                        : pet.gender === 'FEMALE'
                          ? '♀ Cái'
                          : 'Không rõ'}
                    </span>
                    {ageLabel ? (
                      <>
                        <span>·</span>
                        <span>{ageLabel}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <p className="text-foreground-muted text-[12.5px]">
                  <span className="text-foreground-secondary font-semibold">Nhận dạng:</span>{' '}
                  {pet.identification?.trim() ? pet.identification : 'Chưa có'}
                </p>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                  {pet.customer?.id ? (
                    <Link
                      href={`/customers/${pet.customer.id}`}
                      onClick={onClose}
                      className="block"
                    >
                      <PetStatCard
                        icon={User}
                        label="Chủ sở hữu"
                        value={
                          <span className="group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
                            {pet.customer.fullName || ownerName || 'Khách hàng'}
                          </span>
                        }
                        sub={pet.customer.phone || 'Chưa có SĐT'}
                        tone="blue"
                      />
                    </Link>
                  ) : (
                    <PetStatCard
                      icon={User}
                      label="Chủ sở hữu"
                      value={ownerName || 'Khách hàng'}
                      sub="Chưa có thông tin"
                      tone="blue"
                    />
                  )}

                  <PetStatCard
                    icon={Info}
                    label="Tuổi"
                    value={ageLabel || 'Chưa có'}
                    sub={pet.dateOfBirth ? `Sinh ${fmtDate(pet.dateOfBirth)}` : null}
                    tone="blue"
                  />

                  <PetStatCard
                    icon={Scale}
                    label="Cân nặng"
                    value={
                      isEditingWeight ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <input
                            autoFocus
                            type="number"
                            step="0.1"
                            disabled={isSavingWeight}
                            value={weightValue}
                            onChange={(e) => setWeightValue(e.target.value)}
                            className="border-input-border bg-input text-foreground-base focus:border-primary-500 w-[62px] rounded border px-1.5 py-0.5 text-[13px] font-bold tabular-nums outline-none"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleUpdateWeight();
                              if (e.key === 'Escape') setIsEditingWeight(false);
                            }}
                            onBlur={handleUpdateWeight}
                          />
                          <span className="text-[12.5px] font-bold">kg</span>
                        </div>
                      ) : (
                        <div className="flex w-full items-center gap-1.5">
                          <span className="truncate tabular-nums">
                            {hasWeight ? `${pet.weight} kg` : 'Chưa cân'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setWeightValue(hasWeight ? String(pet.weight) : '');
                              setIsEditingWeight(true);
                            }}
                            className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base shrink-0 rounded p-0.5"
                            title="Cập nhật cân nặng"
                          >
                            <Pencil size={11} />
                          </button>
                        </div>
                      )
                    }
                    sub={weightLogs[0]?.date ? `Cập nhật ${fmtDate(weightLogs[0].date)}` : null}
                    tone="amber"
                  />

                  <PetStatCard
                    icon={Syringe}
                    label="Mũi tiêm gần nhất"
                    value={lastVaccination?.vaccineName || 'Chưa có'}
                    sub={lastVaccination?.date ? fmtDate(lastVaccination.date) : null}
                    actionText="Thêm mũi tiêm nhanh"
                    onClick={() => {
                      setEditingVaccination(null);
                      setVacModalOpen(true);
                    }}
                    tone="green"
                  />
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="-mx-5">
              <PageTabs
                sticky={false}
                tabs={tabs}
                activeTab={activeTab}
                onChange={(id) => setActiveTab(id as PetProfileTab)}
              />
            </div>

            {/* Tab Panels */}
            <div>
              {activeTab === 'suggestions' && !hideSuggestions ? (
                <div className="space-y-4">
                  {!hasWeight ? (
                    <div className="bg-amber-500/8 rounded-xl border border-amber-500/30 px-4 py-4 text-center">
                      <p className="text-foreground-base text-[14px] font-bold">Chưa cân lần nào</p>
                      <p className="text-foreground-muted mx-auto mt-1 max-w-lg text-[12.5px]">
                        Cân thú cưng để hệ thống gợi ý gói Spa và bảng giá Hotel chính xác theo hạng
                        cân.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setWeightValue('');
                          setIsEditingWeight(true);
                        }}
                        className="bg-amber-500/12 mt-2.5 inline-flex h-8 items-center rounded-lg border border-amber-500/40 px-3 text-[12.5px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                      >
                        Cập nhật cân nặng ngay
                      </button>
                    </div>
                  ) : null}

                  {pricingSuggestionsQuery.isLoading ? (
                    <div className="border-border bg-background-base text-foreground-muted flex items-center justify-center gap-2 rounded-xl border px-4 py-6 text-[13px]">
                      <Loader2 size={16} className="animate-spin" />
                      Đang tải bảng giá phù hợp với thú cưng...
                    </div>
                  ) : null}

                  {pricingSuggestionsQuery.isError ? (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-4 text-center text-[13px] text-rose-600 dark:text-rose-400">
                      Không tải được bảng giá. Kiểm tra lại cấu hình bảng giá hoặc kết nối API.
                    </div>
                  ) : null}

                  {!pricingSuggestionsQuery.isLoading &&
                  pricingSuggestionsQuery.hasPricingProfile &&
                  suggestedServices.length === 0 ? (
                    <EmptyState
                      icon={<Sparkles size={18} strokeWidth={1.75} />}
                      title="Chưa có dòng bảng giá phù hợp"
                      description="Chưa có dịch vụ nào khớp với loài và hạng cân hiện tại của thú cưng."
                    />
                  ) : null}

                  {activeServicesQuery.data?.groomingSessions?.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle size={15} className="shrink-0" />
                      <span className="font-medium">
                        Đang có {activeServicesQuery.data.groomingSessions.length} phiên spa chờ xử
                        lý:
                      </span>
                      {activeServicesQuery.data.groomingSessions.map((s: any) =>
                        s.orderId ? (
                          <Link
                            key={s.id}
                            href={`/orders/${s.orderId}`}
                            onClick={onClose}
                            className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold hover:bg-amber-500/30"
                          >
                            {s.sessionCode}
                          </Link>
                        ) : (
                          <span
                            key={s.id}
                            className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px]"
                          >
                            {s.sessionCode}
                          </span>
                        ),
                      )}
                    </div>
                  ) : null}

                  {primarySuggestedServices.length > 0 ? (
                    <div className="space-y-2.5">
                      {otherSuggestedServices.length > 0 ? (
                        <p className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                          Dịch vụ chính
                        </p>
                      ) : null}
                      <div className="grid gap-2.5 xl:grid-cols-2">
                        {primarySuggestedServices.map(renderSuggestedServiceCard)}
                      </div>
                    </div>
                  ) : null}

                  {otherSuggestedServices.length > 0 ? (
                    <div className="space-y-2.5">
                      <p className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
                        Dịch vụ khác
                      </p>
                      <div className="grid gap-2.5 xl:grid-cols-2">
                        {otherSuggestedServices.map(renderSuggestedServiceCard)}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {activeTab === 'vaccines' ? (
                <div className="space-y-4">
                  <div className="border-border bg-background-base flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
                    <div>
                      <h3 className="text-foreground-base text-[13.5px] font-semibold">
                        Lịch sử tiêm phòng & tẩy giun
                      </h3>
                      <p className="text-foreground-muted text-[12px]">
                        Quản lý các mũi tiêm của thú cưng
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingVaccination(null);
                        setVacModalOpen(true);
                      }}
                      className={uiButtonPrimaryClass}
                    >
                      <Plus size={14} />
                      Thêm mũi tiêm
                    </button>
                  </div>

                  {/* Vaccination book photos */}
                  <div className="border-border bg-background-base rounded-xl border p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <h4 className="text-foreground-base text-[13px] font-semibold">
                        Ảnh sổ tiêm (tối đa 3 ảnh)
                      </h4>
                      <input
                        ref={vaccinationBookInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleBookPhotoSelection(e.target.files)}
                      />
                      <button
                        type="button"
                        onClick={() => vaccinationBookInputRef.current?.click()}
                        disabled={isSavingBookPhotos}
                        className={uiButtonSecondaryClass}
                      >
                        {isSavingBookPhotos ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <UploadCloud size={14} />
                        )}
                        Cập nhật ảnh
                      </button>
                    </div>

                    {vaccinationBookPhotos.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {vaccinationBookPhotos.map((photoUrl, index) => (
                          <div
                            key={`${photoUrl}-${index}`}
                            className="group relative h-16 w-16 sm:h-20 sm:w-20"
                          >
                            <button
                              type="button"
                              onClick={() => setActiveVaccinationBookPhoto(photoUrl)}
                              className="border-border bg-background-secondary h-full w-full overflow-hidden rounded-lg border transition-transform hover:scale-[1.02]"
                            >
                              <Image
                                src={photoUrl}
                                className="h-full w-full object-cover"
                                alt={`Ảnh sổ tiêm ${index + 1}`}
                                width={120}
                                height={120}
                                unoptimized
                              />
                            </button>
                            <button
                              type="button"
                              title="Xóa ảnh"
                              aria-label="Xóa ảnh sổ tiêm"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleDeleteVaccinationBookPhoto(photoUrl);
                              }}
                              disabled={isSavingBookPhotos}
                              className="ring-background-base absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow ring-2 transition-colors hover:bg-rose-700 disabled:opacity-60"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-foreground-muted mt-2 text-[12.5px]">
                        Chưa có ảnh sổ tiêm.
                      </p>
                    )}
                  </div>

                  {pet.vaccinations?.length ? (
                    <div className="grid gap-2.5">
                      {pet.vaccinations.map((vaccine: any, index: number) => (
                        <div
                          key={vaccine.id}
                          className="border-border bg-background-base hover:border-primary-500/40 flex items-start gap-3 rounded-xl border p-3.5 transition-colors"
                        >
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <Syringe size={15} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <p className="text-foreground-base text-[14px] font-semibold">
                                  {vaccine.vaccineName}
                                </p>
                                {index === 0 ? (
                                  <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                                    Mới nhất
                                  </span>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingVaccination(vaccine);
                                  setVacModalOpen(true);
                                }}
                                className="border-border bg-background-secondary text-foreground-secondary hover:border-primary-500 hover:text-primary-600 inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11.5px] font-medium transition-colors"
                              >
                                <Pencil size={11} />
                                Sửa
                              </button>
                            </div>
                            <p className="text-foreground-muted mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] tabular-nums">
                              <span>
                                Ngày tiêm:{' '}
                                <strong className="text-foreground-base font-medium">
                                  {fmtDate(vaccine.date)}
                                </strong>
                              </span>
                              {vaccine.nextDueDate ? (
                                <span>
                                  Nhắc lại:{' '}
                                  <strong className="text-primary-600 dark:text-primary-400 font-semibold">
                                    {fmtDate(vaccine.nextDueDate)}
                                  </strong>
                                </span>
                              ) : null}
                            </p>
                            {vaccine.notes ? (
                              <p className="border-border/60 bg-background-secondary text-foreground-secondary mt-1.5 rounded-md border px-2.5 py-1.5 text-[12.5px]">
                                {vaccine.notes}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={<Syringe size={18} strokeWidth={1.75} />}
                      title="Chưa có lịch sử tiêm phòng"
                      description="Thêm mũi tiêm để theo dõi lịch nhắc lại cho thú cưng."
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVaccination(null);
                            setVacModalOpen(true);
                          }}
                          className={uiButtonPrimaryClass}
                        >
                          <Plus size={14} />
                          Thêm mũi tiêm đầu tiên
                        </button>
                      }
                    />
                  )}
                </div>
              ) : null}

              {activeTab === 'services' ? (
                serviceHistory.length ? (
                  <div className="space-y-2.5">
                    {serviceHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="border-border bg-background-base flex items-start gap-3 rounded-xl border p-3.5"
                      >
                        <div
                          className={cn(
                            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                            entry.type === 'HOTEL'
                              ? 'bg-primary-500/10 text-primary-600 dark:text-primary-400'
                              : 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
                          )}
                        >
                          {entry.type === 'HOTEL' ? <Hotel size={15} /> : <Scissors size={15} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-foreground-base text-[14px] font-semibold">
                              {entry.label}
                            </p>
                            <span className="border-border bg-background-secondary text-foreground-muted rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase">
                              {entry.type}
                            </span>
                          </div>
                          <p className="text-foreground-muted mt-0.5 text-[12.5px] tabular-nums">
                            {fmtDate(entry.date)}
                            {entry.status ? ` · ${entry.status}` : ''}
                          </p>
                          {entry.note ? (
                            <p className="text-foreground-secondary mt-1 text-[12.5px]">
                              {entry.note}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<Clock3 size={18} strokeWidth={1.75} />}
                    title="Chưa có lịch sử dịch vụ"
                    description="Các phiên Spa và lưu trú Hotel của thú cưng sẽ hiển thị tại đây."
                  />
                )
              ) : null}

              {activeTab === 'updates' ? (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
                      <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
                        Ngày tạo hồ sơ
                      </p>
                      <p className="text-foreground-base mt-0.5 text-[14px] font-semibold tabular-nums">
                        {fmtDate(pet.createdAt)}
                      </p>
                    </div>
                    <div className="border-border bg-background-base rounded-xl border px-3.5 py-2.5">
                      <p className="text-foreground-muted text-[11px] font-semibold uppercase tracking-wider">
                        Cập nhật gần nhất
                      </p>
                      <p className="text-foreground-base mt-0.5 text-[14px] font-semibold tabular-nums">
                        {fmtDate(pet.updatedAt)}
                      </p>
                    </div>
                  </div>

                  {petTimeline.length > 0 ? (
                    <div className="space-y-2.5">
                      {petTimeline.map((entry: any) => {
                        const meta = entry.metadata ?? {};
                        const isInfo = entry.action === 'INFO_UPDATED';
                        const isWeight = entry.action === 'WEIGHT_UPDATED';
                        const isVac =
                          entry.action === 'VACCINATION_ADDED' ||
                          entry.action === 'VACCINATION_UPDATED';
                        const isVacUpdate = entry.action === 'VACCINATION_UPDATED';
                        return (
                          <div
                            key={entry.id}
                            className="border-border bg-background-base rounded-xl border p-3.5"
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={cn(
                                  'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                  isWeight
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                    : isVac
                                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-primary-500/10 text-primary-600 dark:text-primary-400',
                                )}
                              >
                                {isWeight ? (
                                  <Scale size={14} />
                                ) : isVac ? (
                                  <Syringe size={14} />
                                ) : (
                                  <Pencil size={14} />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-foreground-base text-[13.5px] font-semibold">
                                    {isWeight
                                      ? 'Cập nhật cân nặng'
                                      : isVac
                                        ? isVacUpdate
                                          ? 'Sửa mũi tiêm'
                                          : 'Thêm mũi tiêm'
                                        : 'Sửa thông tin'}
                                  </p>
                                  <p className="text-foreground-muted shrink-0 text-[12px] tabular-nums">
                                    {fmtDate(entry.createdAt)}
                                  </p>
                                </div>

                                {isWeight ? (
                                  <p className="text-foreground-muted mt-1 text-[13px]">
                                    <span className="text-foreground-base font-semibold tabular-nums">
                                      {meta.weight} kg
                                    </span>
                                    {meta.notes ? <span> — {meta.notes}</span> : null}
                                  </p>
                                ) : null}

                                {isVac ? (
                                  <p className="text-foreground-muted mt-1 text-[13px]">
                                    <span className="text-foreground-base font-semibold">
                                      {meta.vaccineName}
                                    </span>
                                    {meta.notes ? <span> — {meta.notes}</span> : null}
                                  </p>
                                ) : null}

                                {isInfo &&
                                Array.isArray(meta.changes) &&
                                meta.changes.length > 0 ? (
                                  <ul className="mt-1 space-y-0.5">
                                    {meta.changes.map((c: any, i: number) => (
                                      <li key={i} className="text-foreground-muted text-[12.5px]">
                                        <span className="text-foreground-secondary font-medium">
                                          {c.label}:
                                        </span>{' '}
                                        <span className="line-through opacity-60">
                                          {c.from || 'trống'}
                                        </span>
                                        {' → '}
                                        <span className="text-foreground-base font-medium">
                                          {c.to || 'trống'}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <EmptyState
                      icon={<Info size={18} strokeWidth={1.75} />}
                      title="Chưa có lịch sử thay đổi"
                      description="Các lần cập nhật thông tin, cân nặng và mũi tiêm sẽ được ghi lại tại đây."
                    />
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </AppDialog>

      {editModalOpen && pet ? (
        <PetFormModal
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          customerId={(pet.customerId || pet.customer?.id) ?? ''}
          customerName={ownerName || pet.customer?.fullName || 'Khách hàng'}
          customerPhone={pet.customer?.phone ?? undefined}
          initialData={pet}
          onSaved={() => {
            petQuery.refetch();
            setEditModalOpen(false);
          }}
        />
      ) : null}

      {vacModalOpen && pet ? (
        <QuickVaccinationModal
          isOpen={vacModalOpen}
          petId={pet.id}
          vaccination={editingVaccination}
          onClose={() => {
            setVacModalOpen(false);
            setEditingVaccination(null);
          }}
          onSaved={() => petQuery.refetch()}
        />
      ) : null}

      {activeVaccinationBookPhoto ? (
        <AppDialog
          open={Boolean(activeVaccinationBookPhoto)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setActiveVaccinationBookPhoto(null);
          }}
          title="Ảnh sổ tiêm phòng"
          maxWidth="3xl"
        >
          <div className="flex items-center justify-center">
            <Image
              src={activeVaccinationBookPhoto}
              alt="Ảnh sổ tiêm phòng"
              width={1200}
              height={1200}
              className="max-h-[70dvh] w-auto rounded-xl object-contain"
              unoptimized
            />
          </div>
        </AppDialog>
      ) : null}
    </>
  );
}
