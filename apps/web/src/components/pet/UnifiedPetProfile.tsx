'use client';
import Image from 'next/image';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Clock3,
  Hotel,
  Info,
  PawPrint,
  Scale,
  Scissors,
  Sparkles,
  Syringe,
  User,
  X,
  Pencil,
  Plus,
  Loader2,
  Check,
  AlertTriangle,
  UploadCloud
} from 'lucide-react';
import { petApi } from '@/lib/api/pet.api';
import { pricingApi } from '@/lib/api/pricing.api';
import type { PetProfile } from '@petshop/shared';
import { usePetPricingSuggestions } from '@/app/(dashboard)/pos/_hooks/use-pos-queries';
import { buildServiceImageMap, resolveCartServiceImage } from '@/app/(dashboard)/orders/_components/order/service-image.utils';
import { PetFormModal } from '@/app/(dashboard)/pets/_components/pet-form-modal';
import { QuickVaccinationModal } from './QuickVaccinationModal';
import { usePosStore } from '@/stores/pos.store';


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
  icon: any;
  label: string;
  value: React.ReactNode;
  sub?: string | null;
  tone: 'blue' | 'amber' | 'green';
  actionText?: string;
  onClick?: () => void;
}) {
  const toneClass =
    tone === 'blue'
      ? 'bg-primary-500/10 text-primary-500'
      : tone === 'green'
        ? 'bg-success/10 text-success'
        : 'bg-warning/10 text-warning';

  return (
    <div className="group relative rounded-xl bg-background-secondary p-4 transition-colors hover:bg-background-tertiary">
      <div className="flex items-center gap-3">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${toneClass}`}>
          <Icon size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wider text-foreground-muted/70">
            {label}
          </p>
          <div className="mt-[2px] truncate text-sm font-bold text-foreground inline-flex items-center gap-1.5 flex-wrap min-w-0">{value}</div>
          {sub ? <p className="mt-[2px] text-[11px] text-foreground-muted/50">{sub}</p> : null}
        </div>
      </div>
      {actionText && onClick ? (
        <button
          onClick={onClick}
          title={actionText}
          className="absolute right-3 top-3 rounded bg-background-base p-1 text-foreground-muted opacity-0 shadow-sm transition-opacity hover:bg-primary-500 hover:text-white group-hover:opacity-100 flex items-center justify-center"
        >
          <Pencil size={12} />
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
  hideSuggestions?: boolean; // Flag to hide the suggestions tab in CRM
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
  const [activeTab, setActiveTab] = useState<PetProfileTab>(hideSuggestions ? 'services' : 'suggestions');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [vacModalOpen, setVacModalOpen] = useState(false);
  const [editingVaccination, setEditingVaccination] = useState<PetProfile['vaccinations'] extends Array<infer T> ? T | null : null>(null);
  const [isAddingUpdate, setIsAddingUpdate] = useState(false);
  const [updateWeightValue, setUpdateWeightValue] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [isSavingWeight, setIsSavingWeight] = useState(false);
  const [isEditingWeight, setIsEditingWeight] = useState(false);
  const [weightValue, setWeightValue] = useState('');
  const [isSavingBookPhotos, setIsSavingBookPhotos] = useState(false);
  const [activeVaccinationBookPhoto, setActiveVaccinationBookPhoto] = useState<string | null>(null);
  const vaccinationBookInputRef = useRef<HTMLInputElement | null>(null);

  const petQuery = useQuery({
    queryKey: ['pet', petId], // Unified query key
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
  const cartItems = cartItemsOverride ?? (mode === 'pos' ? posActiveTab?.cart ?? [] : []);

  const getCartMatchesCount = (service: any) =>
    cartItems.filter(
      (item) => item.petId === petId && (
        item.serviceId === service.id ||
        (item.sku && service.sku && item.sku === service.sku) ||
        (item.description === service.name && (
          (item.type === 'grooming' && service.suggestionKind === 'SPA') ||
          (item.type === 'hotel' && service.suggestionKind === 'HOTEL') ||
          item.type === 'service'
        ))
      )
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
    () => buildServiceImageMap(Array.isArray(serviceImagesQuery.data) ? serviceImagesQuery.data : []),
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
  const primarySuggestedServices = allSuggestedServices.filter((service: any) => !isOtherSuggestedService(service)).slice(0, 20);
  const otherSuggestedServices = allSuggestedServices.filter(isOtherSuggestedService);
  const suggestedServices = [...primarySuggestedServices, ...otherSuggestedServices];

  if (!isOpen || !petId) return null;

  const tabs = [
    ...(hideSuggestions ? [] : [{ id: 'suggestions' as const, label: 'Gợi ý', count: suggestedServices.length, icon: Sparkles }]),
    { id: 'services' as const, label: 'Dịch vụ', count: serviceHistory.length, icon: Clock3 },
    { id: 'vaccines' as const, label: 'Tiêm phòng', count: pet?.vaccinations?.length ?? 0, icon: Syringe },
    { id: 'updates' as const, label: 'Lịch sử', count: petTimeline.length, icon: Info },
  ];

  const handleAddUpdate = async () => {
    if (!updateWeightValue && !updateNote) return;

    // Default to current weight if only note is provided
    const weightToSave = updateWeightValue ? Number(updateWeightValue) : (pet?.weight || 0.1);

    try {
      setIsSavingWeight(true);
      await petApi.addWeightLog(pet!.id, {
        weight: weightToSave,
        notes: updateNote
      });
      petQuery.refetch();
      setIsAddingUpdate(false);
      setUpdateNote('');
      setUpdateWeightValue('');
    } catch (error) {
      console.error(error);
    } finally {
      setIsSavingWeight(false);
    }
  };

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

  const handleOpenVaccinationBookPicker = () => {
    vaccinationBookInputRef.current?.click();
  };

  const handleBookPhotoSelection = async (files: FileList | null) => {
    if (!pet?.id) return;
    const nextFiles = Array.from(files ?? []);

    if (nextFiles.length === 0) {
      return;
    }

    if (nextFiles.length > 3) {
      toast.error('Chi được chọn tối đa 3 ảnh sổ tiêm');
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

  const handleSaveVaccinationBookPhotos = () => {
    if (!pet?.id) return;
    if (isSavingBookPhotos) {
      return;
    }
    handleOpenVaccinationBookPicker();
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
      toast.success('Da xoa anh so tiem');
      await petQuery.refetch();
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Khong the xoa anh so tiem');
    } finally {
      setIsSavingBookPhotos(false);
    }
  };

  const renderSuggestedServiceCard = (service: any) => {
    const serviceImage = resolveCartServiceImage(service, serviceImageMap);

    return (
      <div
        key={service.id}
        onClick={() => canSelectSuggestedService(service) && onSelectService?.(service, pet!.id, pet!.name)}
        className={`group relative flex ${canSelectSuggestedService(service) ? 'cursor-pointer hover:bg-background' : ''} ${isInCart(service) ? 'ring-2 ring-[#0089A1] bg-[#0089A1]/10' : 'bg-background-secondary'} items-stretch gap-3 rounded-xl p-3 transition-colors`}
      >
        {isInCart(service) && (
          <div className="absolute top-2 right-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[#0089A1] shadow-sm">
            <Check size={12} className="text-white" />
          </div>
        )}

        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-background-tertiary text-foreground-muted">
          {serviceImage ? (
            <Image
              src={serviceImage}
              alt={service.name}
              className="h-full w-full object-cover"
              width={160}
              height={160}
              unoptimized
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {service.suggestionKind === 'HOTEL' ? <Hotel size={22} /> : <Scissors size={22} />}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 items-start justify-between gap-4 py-1 pr-1">
          <div className="flex min-h-[62px] min-w-0 flex-col justify-between">
            <span
              className={`inline-flex w-fit rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${service.suggestionKind === 'HOTEL'
                ? 'bg-primary-500/10 text-primary-500'
                : service.suggestionKind === 'SPA'
                  ? 'bg-pink-500/10 text-pink-500'
                  : 'bg-warning/10 text-warning'
                }`}
            >
              {service.suggestionKind}
            </span>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <h3 className={`truncate text-[15px] font-bold text-foreground transition-colors ${onSelectService ? 'group-hover:text-primary-500' : ''}`}>
                {service.name}
              </h3>
              {service.weightBandLabel ? (
                <span className="text-[12px] font-normal text-foreground-muted">
                  · {service.weightBandLabel}
                </span>
              ) : (
                <span className="inline-flex items-center rounded bg-foreground-muted/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground-muted">
                  Giá cố định
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 text-right">
            <p className={`text-[17px] font-bold text-foreground transition-colors ${onSelectService ? 'group-hover:text-primary-500' : ''}`}>
              {money(service.sellingPrice ?? service.price ?? 0)}
            </p>
            {service.duration ? (
              <p className="mt-0.5 text-[11px] text-foreground-muted">{service.duration} phút</p>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 app-modal-overlay"
        style={{ backgroundColor: 'color-mix(in srgb, var(--color-background-base) 58%, transparent)' }}
        onClick={onClose}
      />
      <div className="relative flex h-full max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-background-tertiary shadow-2xl animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-2 text-foreground">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-500/10 text-primary-500">
              <PawPrint size={20} />
            </div>
            <h2 className="text-lg font-bold">
              Hồ sơ Thú cưng <span className="font-normal text-foreground-muted">— {ownerName || pet?.customer?.fullName || 'Khách hàng'}</span>
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-foreground-muted transition-colors hover:bg-background-secondary hover:text-foreground"
            >
              <Pencil size={14} /> Sửa
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-foreground-muted transition-colors hover:bg-red-500/10 hover:text-red-500"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {petQuery.isLoading ? (
          <div className="flex min-h-[400px] items-center justify-center text-foreground-muted">
            <div className="flex flex-col items-center gap-3">
              <PawPrint size={30} className="animate-pulse opacity-50" />
              <span>Đang tải hồ sơ pet...</span>
            </div>
          </div>
        ) : petQuery.isError || !pet ? (
          <div className="flex min-h-[400px] flex-col items-center justify-center gap-3 text-foreground-muted">
            <PawPrint size={30} className="opacity-50" />
            <p>Không tải được hồ sơ pet.</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <div className="px-6 py-5">
              <div className="flex flex-col gap-5">
                <div className="flex items-start gap-5">
                  <div className="shrink-0 rounded-2xl bg-background-secondary text-5xl font-black uppercase text-foreground-muted shadow-inner overflow-hidden">
                    {pet?.avatar ? (
                      <Image src={avatarUrl ?? ''} alt={pet.name ?? 'Pet'} className="block rounded-2xl object-cover" width={120} height={120} unoptimized />
                    ) : (
                      <div className="flex h-[88px] w-[88px] items-center justify-center">
                        <span className="opacity-50">{pet.name?.charAt(0)}</span>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 pt-1">
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="text-3xl font-bold tracking-tight text-foreground">
                          {pet.name}
                        </h2>
                        {pet.temperament ? (
                          <div className="flex items-center gap-1.5 rounded-lg border border-violet-500/20 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-400">
                            <span>{pet.temperament}</span>
                            <button
                              type="button"
                              onClick={() => setEditModalOpen(true)}
                              className="text-violet-500 transition-colors hover:text-violet-700 dark:hover:text-violet-300"
                              title="Cập nhật tính cách"
                            >
                              <Pencil size={10} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditModalOpen(true)}
                            className="flex items-center gap-1.5 rounded-lg border border-dashed border-border px-2.5 py-1 text-[11px] text-foreground-muted transition-colors hover:border-primary-500 hover:text-primary-500"
                            title="Thêm tính cách"
                          >
                            <span>Tính cách?</span>
                            <Pencil size={10} />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-500">
                          {pet.species || 'PET'}
                        </span>
                        {pet.breed ? (
                          <span className="ml-1 text-[13px] font-bold text-foreground">{pet.breed}</span>
                        ) : null}
                        <span className="mx-1 text-[13px] text-foreground-muted">•</span>
                        <span className="text-[13px] text-foreground-muted">{pet.gender === 'MALE' ? '♂ Đực' : pet.gender === 'FEMALE' ? '♀ Cái' : 'Không rõ'}</span>
                        {ageLabel ? (
                          <>
                            <span className="mx-1 text-[13px] text-foreground-muted">•</span>
                            <span className="text-[13px] text-foreground-muted">{ageLabel}</span>
                          </>
                        ) : null}
                      </div>
                      <div className="mt-2 text-sm text-foreground-muted">
                        <span className="font-medium text-foreground">Nhận dạng:</span>{' '}
                        {pet.identification?.trim() ? pet.identification : 'Chưa có'}
                      </div>
                    </div>

                    <div className="mt-5 grid flex-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                      {pet.customer?.id ? (
                        <Link href={`/customers/${pet.customer.id}`} onClick={onClose} className="block transition-transform hover:scale-[1.02]">
                          <PetStatCard
                            icon={User}
                            label="Chủ sở hữu"
                            value={
                              <span className="group-hover:text-primary-500 transition-colors">
                                {pet.customer.fullName || ownerName || 'Khách hàng'}
                              </span>
                            }
                            sub={pet.customer.phone || 'Chưa có số điện thoại'}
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
                        value={ageLabel || 'Chưa có ngày sinh'}
                        sub={pet.dateOfBirth ? `Sinh ngày ${fmtDate(pet.dateOfBirth)}` : null}
                        tone="blue"
                      />
                      <PetStatCard
                        icon={Scale}
                        label="Cân nặng"
                        value={
                          isEditingWeight ? (
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <input
                                autoFocus
                                type="number"
                                step="0.1"
                                disabled={isSavingWeight}
                                value={weightValue}
                                onChange={(e) => setWeightValue(e.target.value)}
                                className="w-[60px] min-w-0 rounded bg-background border border-border px-1.5 py-0.5 text-sm font-bold text-foreground"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleUpdateWeight()
                                  if (e.key === 'Escape') setIsEditingWeight(false)
                                }}
                                onBlur={handleUpdateWeight}
                              />
                              <span className="text-sm font-bold">kg</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 w-full">
                              <span className="truncate">{hasWeight ? `${pet.weight} kg` : 'Chưa cân lần nào'}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setWeightValue(hasWeight ? String(pet.weight) : '')
                                  setIsEditingWeight(true)
                                }}
                                className="shrink-0 flex items-center justify-center p-1 rounded hover:bg-background-tertiary text-foreground-muted transition-colors"
                              >
                                <Pencil size={12} />
                              </button>
                            </div>
                          )
                        }
                        sub={
                          weightLogs[0]?.date
                            ? `Cập nhật ${fmtDate(weightLogs[0].date)}`
                            : null
                        }
                        tone="amber"
                      />
                      <PetStatCard
                        icon={Syringe}
                        label="Mũi tiêm gần nhất"
                        value={lastVaccination?.vaccineName || 'Chưa có'}
                        sub={
                          lastVaccination?.date
                            ? fmtDate(lastVaccination.date)
                            : null
                        }
                        actionText="Cập nhật nhanh"
                        onClick={() => setVacModalOpen(true)}
                        tone="green"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-y border-border px-6 sticky top-0 bg-background-tertiary z-10">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors ${active
                      ? 'border-primary-500 text-primary-500'
                      : 'border-transparent text-foreground-muted hover:text-foreground'
                      }`}
                  >
                    <Icon size={16} />
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            <div className="px-6 py-5">
              {activeTab === 'suggestions' && !hideSuggestions ? (
                <div className="space-y-4">
                  {!hasWeight ? (
                    <div className="rounded-xl border border-warning/20 bg-warning/5 px-6 py-6 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-warning/10 text-warning">
                        <Scale size={24} />
                      </div>
                      <p className="mt-3 text-lg font-bold text-foreground">Chưa cân lần nào</p>
                      <p className="mx-auto mt-2 max-w-lg text-sm text-foreground-muted">
                        Cân pet để hệ thống gợi ý gói spa và bảng giá hotel chính xác theo hạng cân.
                      </p>
                      <button
                        onClick={() => { setActiveTab('updates') }}
                        className="mt-4 inline-flex rounded-lg bg-warning/10 px-4 py-2 text-sm font-medium text-warning transition hover:bg-warning/20"
                      >
                        Cập nhật cân nặng ngay
                      </button>
                    </div>
                  ) : null}

                  {pricingSuggestionsQuery.isLoading ? (
                    <div className="rounded-xl border border-border bg-background-secondary px-6 py-8 text-center text-sm text-foreground-muted">
                      <Loader2 size={24} className="animate-spin mx-auto opacity-50 mb-2" />
                      Đang tải bảng giá phù hợp với thú cưng...
                    </div>
                  ) : null}

                  {pricingSuggestionsQuery.isError ? (
                    <div className="rounded-xl border border-error/20 bg-error/5 px-6 py-6 text-center text-sm text-error">
                      Không tải được bảng giá. Kiểm tra lại cấu hình bảng giá hoặc kết nối API.
                    </div>
                  ) : null}

                  {!pricingSuggestionsQuery.isLoading && pricingSuggestionsQuery.hasPricingProfile && suggestedServices.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border px-6 py-8 text-center text-sm text-foreground-muted">
                      Chưa có dòng bảng giá phù hợp với loài và hạng cân hiện tại của thú cưng.
                    </div>
                  ) : null}

                  {activeServicesQuery.data?.groomingSessions?.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                      <AlertTriangle size={16} className="shrink-0" />
                      <span className="font-medium mr-1">Đang có {activeServicesQuery.data.groomingSessions.length} phiên spa đang chờ xử lý:</span>
                      {activeServicesQuery.data.groomingSessions.map((s: any) => (
                        s.orderId ? (
                          <Link
                            key={s.id}
                            href={`/orders/${s.orderId}`}
                            onClick={onClose}
                            className="font-mono text-[11px] bg-warning/20 hover:bg-warning/30 px-2 py-0.5 rounded transition-colors"
                          >
                            {s.sessionCode}
                          </Link>
                        ) : (
                          <span
                            key={s.id}
                            className="font-mono text-[11px] bg-warning/20 px-2 py-0.5 rounded"
                          >
                            {s.sessionCode}
                          </span>
                        )
                      ))}
                    </div>
                  )}

                  {primarySuggestedServices.length > 0 ? (
                    <div className="space-y-3">
                      {otherSuggestedServices.length > 0 ? (
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground-muted">Dịch vụ chính</p>
                        </div>
                      ) : null}
                      <div className="grid gap-3 xl:grid-cols-2">
                        {primarySuggestedServices.map(renderSuggestedServiceCard)}
                      </div>
                    </div>
                  ) : null}

                  {otherSuggestedServices.length > 0 ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground-muted">Dịch vụ khác</p>
                      </div>
                      <div className="grid gap-3 xl:grid-cols-2">
                        {otherSuggestedServices.map(renderSuggestedServiceCard)}
                      </div>
                    </div>
                  ) : null}

                  <div className="hidden gap-3 xl:grid-cols-2">
                    {suggestedServices.map((service: any) => (
                      <div
                        key={service.id}
                        onClick={() => canSelectSuggestedService(service) && onSelectService?.(service, pet.id, pet.name)}
                        className={`group relative flex ${canSelectSuggestedService(service) ? 'cursor-pointer hover:bg-background' : ''} ${isInCart(service) ? 'ring-2 ring-[#0089A1] bg-[#0089A1]/10' : 'bg-background-secondary'} flex-col justify-between rounded-xl p-4 transition-colors`}
                      >
                        {isInCart(service) && (
                          <div className="absolute top-2 right-2 w-5 h-5 bg-[#0089A1] rounded-full flex items-center justify-center shadow-sm">
                            <Check size={12} className="text-white" />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex min-h-[50px] flex-col justify-between">
                            <span
                              className={`inline-flex w-fit rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${service.suggestionKind === 'HOTEL'
                                ? 'bg-primary-500/10 text-primary-500'
                                : service.suggestionKind === 'SPA'
                                  ? 'bg-pink-500/10 text-pink-500'
                                  : 'bg-warning/10 text-warning'
                                }`}
                            >
                              {service.suggestionKind}
                            </span>

                            <div className="mt-4 flex flex-wrap items-center gap-1.5">
                              <h3 className={`truncate text-[15px] font-bold text-foreground transition-colors ${onSelectService ? 'group-hover:text-primary-500' : ''}`}>
                                {service.name}
                              </h3>
                              {service.weightBandLabel ? (
                                <span className="text-[12px] font-normal text-foreground-muted">
                                  · {service.weightBandLabel}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold bg-foreground-muted/10 text-foreground-muted">
                                  Giá cố định
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className={`text-[17px] font-bold text-foreground transition-colors ${onSelectService ? 'group-hover:text-primary-500' : ''}`}>
                              {money(service.sellingPrice ?? service.price ?? 0)}
                            </p>
                            {service.duration ? (
                              <p className="mt-0.5 text-[11px] text-foreground-muted">{service.duration} phút</p>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {activeTab === 'vaccines' ? (
                <div className="space-y-4">
                  <div className="flex justify-between items-center bg-background-secondary p-3 rounded-xl border border-border">
                    <div>
                      <h3 className="font-semibold text-sm">Lịch sử tiêm phòng & tẩy giun</h3>
                      <p className="text-xs text-foreground-muted mt-0.5">Quản lý các mũi tiêm của thú cưng</p>
                    </div>
                    <button
                      onClick={() => {
                        setEditingVaccination(null);
                        setVacModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 bg-primary-500 hover:bg-primary-600 text-white px-3 py-1.5 rounded-lg text-sm font-medium transition-colors shadow-sm shadow-primary-500/20"
                    >
                      <Plus size={14} /> Thêm mũi tiêm
                    </button>
                  </div>

                  <div className="rounded-xl border border-border bg-background-secondary p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">Ảnh sổ tiêm</h4>
                      </div>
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
                        onClick={() => void handleSaveVaccinationBookPhotos()}
                        disabled={isSavingBookPhotos}
                        className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-primary-500 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isSavingBookPhotos ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />}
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
                              className="h-full w-full overflow-hidden rounded-lg border border-border/60 bg-background shadow-sm transition-transform hover:scale-[1.02]"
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
                              aria-label="Xoá ảnh sổ tiêm"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleDeleteVaccinationBookPhoto(photoUrl);
                              }}
                              disabled={isSavingBookPhotos}
                              className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow ring-2 ring-background-secondary transition-colors hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-3 text-sm text-foreground-muted">
                        Chưa có ảnh sổ tiêm
                      </div>
                    )}
                  </div>

                  {pet.vaccinations?.length ? (
                    <div className="grid gap-3">
                      {pet.vaccinations.map((vaccine: any, index: number) => (
                        <div
                          key={vaccine.id}
                          className="flex items-start gap-4 rounded-xl border border-border bg-background-secondary p-4 transition-colors hover:border-primary-500/50"
                        >
                          <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
                            <Syringe size={16} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-base font-semibold text-foreground">
                                {vaccine.vaccineName}
                              </p>
                              {index === 0 ? (
                                <span className="rounded-md bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success uppercase">
                                  Mới nhất
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingVaccination(vaccine);
                                  setVacModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground-muted transition-colors hover:border-primary-500 hover:text-primary-500"
                              >
                                <Pencil size={12} />
                                Sửa
                              </button>
                            </div>
                            <p className="mt-1 text-sm text-foreground-muted flex gap-3">
                              <span><span className="opacity-70">Tiêm:</span> {fmtDate(vaccine.date)}</span>
                              {vaccine.nextDueDate ? <span><span className="opacity-70">Hẹn nhắc lại:</span> <span className="text-primary-500 font-medium">{fmtDate(vaccine.nextDueDate)}</span></span> : null}
                            </p>
                            {vaccine.notes ? (
                              <p className="mt-2 text-sm text-foreground-muted/80 bg-background/50 p-2 rounded-lg border border-border/50">{vaccine.notes}</p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 text-foreground-muted rounded-xl border border-dashed border-border bg-background-secondary/50">
                      <Syringe size={28} className="opacity-40" />
                      <p>Chưa có lịch sử tiêm phòng.</p>
                      <button
                        onClick={() => {
                          setEditingVaccination(null);
                          setVacModalOpen(true);
                        }}
                        className="text-primary-500 font-medium hover:underline text-sm"
                      >
                        Thêm mũi tiêm đầu tiên
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {activeTab === 'services' ? (
                serviceHistory.length ? (
                  <div className="space-y-3">
                    {serviceHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-start gap-4 rounded-xl border border-border bg-background-secondary p-4"
                      >
                        <div
                          className={`mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${entry.type === 'HOTEL'
                            ? 'bg-primary-500/10 text-primary-500'
                            : 'bg-pink-500/10 text-pink-500'
                            }`}
                        >
                          {entry.type === 'HOTEL' ? <Hotel size={16} /> : <Scissors size={16} />}
                        </div>
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-base font-semibold text-foreground">{entry.label}</p>
                            <span className="rounded-md border border-border px-2 py-0.5 text-[10px] font-bold uppercase text-foreground-muted">
                              {entry.type}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-foreground-muted">
                            {fmtDate(entry.date)}
                            {entry.status ? ` · ${entry.status}` : ''}
                          </p>
                          {entry.note ? (
                            <p className="mt-2 text-sm text-foreground-muted/70">{entry.note}</p>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 text-foreground-muted rounded-xl border border-dashed border-border bg-background-secondary/50">
                    <Clock3 size={28} className="opacity-40" />
                    <p>Pet này chưa có lịch sử dịch vụ.</p>
                  </div>
                )
              ) : null}

              {activeTab === 'updates' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-background-secondary p-4 flex flex-col justify-center">
                      <p className="text-xs uppercase tracking-wider text-foreground-muted font-bold">Ngày tạo hồ sơ</p>
                      <p className="mt-1 text-lg font-semibold text-foreground">{fmtDate(pet.createdAt)}</p>
                    </div>
                    <div className="rounded-xl border border-border bg-background-secondary p-4 flex flex-col justify-center">
                      <p className="text-xs uppercase tracking-wider text-foreground-muted font-bold">Cập nhật gần nhất</p>
                      <p className="mt-1 text-lg font-semibold text-foreground">{fmtDate(pet.updatedAt)}</p>
                    </div>
                  </div>

                  <div className="flex items-center mt-4 mb-2">
                    <h3 className="font-semibold text-sm">Lịch sử thay đổi</h3>
                  </div>

                  {petTimeline.length > 0 ? (
                    <div className="space-y-3">
                      {petTimeline.map((entry: any) => {
                        const meta = (entry.metadata ?? {})
                        const isInfo = entry.action === 'INFO_UPDATED'
                        const isWeight = entry.action === 'WEIGHT_UPDATED'
                        const isVac = entry.action === 'VACCINATION_ADDED' || entry.action === 'VACCINATION_UPDATED'
                        const isVacUpdate = entry.action === 'VACCINATION_UPDATED'
                        return (
                          <div key={entry.id} className="rounded-xl border border-border bg-background-secondary p-4">
                            <div className="flex items-start gap-3">
                              <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isWeight ? 'bg-amber-500/10 text-amber-500'
                                : isVac ? 'bg-success/10 text-success'
                                  : 'bg-primary-500/10 text-primary-500'
                                }`}>
                                {isWeight ? <Scale size={14} /> : isVac ? <Syringe size={14} /> : <Pencil size={14} />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-semibold text-foreground">
                                    {isWeight ? 'Cập nhật cân nặng'
                                      : isVac ? (isVacUpdate ? 'Sửa mũi tiêm' : 'Thêm mũi tiêm')
                                        : 'Sửa thông tin'}
                                  </p>
                                  <p className="text-xs text-foreground-muted shrink-0">{fmtDate(entry.createdAt)}</p>
                                </div>

                                {isWeight && (
                                  <p className="mt-1 text-sm text-foreground-muted">
                                    <span className="font-semibold text-foreground">{meta.weight} kg</span>
                                    {meta.notes ? <span> — {meta.notes}</span> : null}
                                  </p>
                                )}

                                {isVac && (
                                  <p className="mt-1 text-sm text-foreground-muted">
                                    <span className="font-semibold text-foreground">{meta.vaccineName}</span>
                                    {meta.notes ? <span> — {meta.notes}</span> : null}
                                  </p>
                                )}

                                {isInfo && Array.isArray(meta.changes) && meta.changes.length > 0 && (
                                  <ul className="mt-1.5 space-y-0.5">
                                    {meta.changes.map((c: any, i: number) => (
                                      <li key={i} className="text-sm text-foreground-muted">
                                        <span className="font-medium text-foreground">{c.label}:</span>{' '}
                                        <span className="line-through opacity-50">{c.from || 'trống'}</span>{' → '}
                                        <span className="text-foreground font-medium">{c.to || 'trống'}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="text-sm text-foreground-muted p-6 rounded-xl border border-dashed border-border text-center">
                      Chưa có lịch sử thay đổi nào được ghi lại
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {editModalOpen && (
        <PetFormModal
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          customerId={(pet?.customerId || pet?.customer?.id) ?? ''}
          customerName={ownerName || pet?.customer?.fullName || 'Khách hàng'}
          customerPhone={pet?.customer?.phone ?? undefined}
          initialData={pet}
          onSaved={() => {
            petQuery.refetch();
            setEditModalOpen(false);
          }}
        />
      )}

      {vacModalOpen && (
        <QuickVaccinationModal
          isOpen={vacModalOpen}
          petId={pet!.id}
          vaccination={editingVaccination}
          onClose={() => {
            setVacModalOpen(false);
            setEditingVaccination(null);
          }}
          onSaved={() => petQuery.refetch()}
        />
      )}

      {activeVaccinationBookPhoto ? (
        <div className="fixed inset-0 z-120 flex items-center justify-center bg-black/70 p-4" onClick={() => setActiveVaccinationBookPhoto(null)}>
          <button
            type="button"
            onClick={() => setActiveVaccinationBookPhoto(null)}
            className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white transition-colors hover:bg-black/70"
          >
            <X size={18} />
          </button>
          <div className="max-h-[85vh] max-w-[85vw]" onClick={(e) => e.stopPropagation()}>
            <Image
              src={activeVaccinationBookPhoto}
              alt="Ảnh sổ tiêm phòng"
              width={1200}
              height={1200}
              className="max-h-[85vh] w-auto rounded-xl object-contain"
              unoptimized
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
