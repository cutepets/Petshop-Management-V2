'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Clock3, ImagePlus, Loader2, Pencil, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { PageContainer } from '@/components/layout/PageLayout';
import { AppDialog } from '@/components/ui/app-dialog';
import {
  uiButtonDangerClass,
  uiButtonPrimaryClass,
  uiButtonSecondaryClass,
  uiInputClass,
  uiSelectClass,
  uiTextareaClass,
} from '@/components/ui/form-layout';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { useAuthorization } from '@/hooks/useAuthorization';
import { uploadApi } from '@/lib/api';
import { inventoryApi } from '@/lib/api/inventory.api';

type ServiceDraft = {
  name: string;
  code: string;
  price: string;
  costPrice: string;
  vat: string;
  unit: string;
  categoryId: string;
  description: string;
  durationMinutes: string;
  image: string;
};

const emptyDraft: ServiceDraft = {
  name: '',
  code: '',
  price: '',
  costPrice: '',
  vat: '0',
  unit: 'lần',
  categoryId: '',
  description: '',
  durationMinutes: '',
  image: '',
};

function toDraft(service: any): ServiceDraft {
  return {
    name: service.name ?? '',
    code: service.code ?? '',
    price: String(service.price ?? service.basePrice ?? ''),
    costPrice: service.costPrice == null ? '' : String(service.costPrice),
    vat: String(service.vat ?? 0),
    unit: service.unit ?? 'lần',
    categoryId: service.categoryId ?? '',
    description: service.description ?? '',
    durationMinutes: String(service.durationMinutes ?? service.duration ?? ''),
    image: service.image ?? '',
  };
}

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`;
}

export function ServiceDetailView({ serviceId }: { serviceId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization();
  const canRead = hasAnyPermission(['service.read']);
  const canUpdate = hasAnyPermission(['service.update']);
  const canDelete = hasAnyPermission(['service.delete']);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [draft, setDraft] = useState<ServiceDraft>(emptyDraft);
  const [imageUploading, setImageUploading] = useState(false);

  const serviceQuery = useQuery({
    queryKey: ['service-detail', serviceId],
    queryFn: () => inventoryApi.getService(serviceId),
    enabled: canRead,
  });
  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories'],
    queryFn: () => inventoryApi.getCategories(),
    enabled: isEditOpen,
  });
  const service = serviceQuery.data?.data;
  const categories = categoriesQuery.data?.data ?? categoriesQuery.data ?? [];

  useEffect(() => {
    if (service) setDraft(toDraft(service));
  }, [service]);

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard');
  }, [authLoading, canRead, router]);

  const updateMutation = useMutation({
    mutationFn: () =>
      inventoryApi.updateService(serviceId, {
        name: draft.name.trim(),
        code: draft.code.trim() || undefined,
        type: service?.type ?? 'OTHER',
        price: Number(draft.price) || 0,
        costPrice: draft.costPrice ? Number(draft.costPrice) : undefined,
        vat: Number(draft.vat) || 0,
        unit: draft.unit.trim() || 'lần',
        categoryId: draft.categoryId || undefined,
        description: draft.description.trim() || undefined,
        durationMinutes: draft.durationMinutes ? Number(draft.durationMinutes) : undefined,
        image: draft.image || undefined,
      }),
    onSuccess: () => {
      toast.success('Đã cập nhật dịch vụ');
      queryClient.invalidateQueries({ queryKey: ['service-detail', serviceId] });
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] });
      setIsEditOpen(false);
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message ?? 'Không thể cập nhật dịch vụ'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => inventoryApi.deleteService(serviceId),
    onSuccess: () => {
      toast.success('Đã lưu trữ dịch vụ');
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] });
      router.push('/products/services');
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message ?? 'Không thể lưu trữ dịch vụ'),
  });

  const handleDelete = async () => {
    if (service && (await confirmDialog(`Lưu trữ dịch vụ "${service.name}"?`)))
      deleteMutation.mutate();
  };

  const uploadImage = async (file: File) => {
    setImageUploading(true);
    try {
      const image = await uploadApi.uploadImage(file, {
        scope: 'services',
        ownerType: 'SERVICE',
        ownerId: serviceId,
        fieldName: 'image',
        displayName: draft.name || service?.name || 'service',
      });
      setDraft((current) => ({ ...current, image }));
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh');
    } finally {
      setImageUploading(false);
    }
  };

  if (authLoading || !canRead) return null;
  if (serviceQuery.isLoading)
    return (
      <div className="text-foreground-muted flex h-40 items-center justify-center">
        <Loader2 className="animate-spin" size={22} />
      </div>
    );
  if (!service) return <div className="text-error p-6 text-center">Không tìm thấy dịch vụ</div>;

  const duration = service.durationMinutes ?? service.duration;

  return (
    <PageContainer maxWidth="full" className="min-w-0 overflow-auto p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/products/services"
          className="text-foreground-muted hover:text-primary-500 inline-flex items-center gap-2 text-sm transition-colors"
        >
          <ArrowLeft size={16} /> Dịch vụ
        </Link>
        <div className="flex items-center gap-2">
          {canUpdate && (
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className={uiButtonSecondaryClass}
            >
              <Pencil size={15} /> Sửa
            </button>
          )}
          {canDelete && service.isActive !== false && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleteMutation.isPending}
              className={uiButtonDangerClass}
            >
              <Trash2 size={15} /> Xóa
            </button>
          )}
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <section className="border-border bg-background-secondary min-w-0 rounded-xl border p-4">
          <div className="border-border bg-background-tertiary flex aspect-square items-center justify-center overflow-hidden rounded-xl border">
            {service.image ? (
              <Image
                src={service.image}
                alt={service.name}
                width={500}
                height={500}
                unoptimized
                className="h-full w-full object-cover"
              />
            ) : (
              <Clock3 size={48} className="text-foreground-muted/50" />
            )}
          </div>
          <h1 className="text-foreground-base mt-4 text-lg font-bold">{service.name}</h1>
          <p className="text-foreground-muted mt-1 font-mono text-xs">
            {service.code || 'Không có mã'}
          </p>
          <span
            className={`mt-3 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${service.isActive === false ? 'bg-background-tertiary text-foreground-muted' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}
          >
            {service.isActive === false ? 'Đã lưu trữ' : 'Đang bán'}
          </span>
        </section>

        <section className="border-border bg-background-secondary min-w-0 rounded-xl border p-4">
          <h2 className="text-foreground-base text-[15px] font-semibold">Thông tin dịch vụ</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <InfoItem
              label="Giá bán"
              value={formatMoney(Number(service.price ?? service.basePrice ?? 0))}
            />
            <InfoItem
              label="Giá vốn"
              value={service.costPrice == null ? '—' : formatMoney(Number(service.costPrice))}
            />
            <InfoItem label="Thời lượng" value={duration ? `${duration} phút` : '—'} />
            <InfoItem label="Đơn vị" value={service.unit || 'lần'} />
            <InfoItem label="VAT" value={`${Number(service.vat ?? 0)}%`} />
            <InfoItem label="Tồn kho" value="Không áp dụng" />
          </div>
          <div className="border-border mt-4 border-t pt-3">
            <div className="text-foreground-muted text-[11px] font-bold uppercase tracking-wider">
              Mô tả
            </div>
            <p className="text-foreground-secondary mt-1.5 whitespace-pre-wrap text-[13px]">
              {service.description || 'Chưa có mô tả'}
            </p>
          </div>
        </section>
      </div>

      {Array.isArray(service.variants) && service.variants.length > 0 && (
        <section className="border-border bg-background-secondary min-w-0 overflow-hidden rounded-xl border">
          <div className="border-border bg-background-tertiary/40 border-b px-4 py-2.5">
            <h2 className="text-foreground-base text-[14px] font-semibold">Phiên bản dịch vụ</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-[13px]">
              <thead className="border-border bg-background-tertiary text-foreground-secondary sticky top-0 z-10 border-b text-[11px] font-bold uppercase tracking-wider">
                <tr className="h-9">
                  <th className="px-3 py-1.5">Tên</th>
                  <th className="px-3 py-1.5">Mã</th>
                  <th className="px-3 py-1.5 text-right">Giá</th>
                  <th className="px-3 py-1.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-border bg-background-secondary divide-y">
                {service.variants.map((variant: any) => (
                  <tr key={variant.id} className="hover:bg-background-tertiary/50 h-9">
                    <td className="text-foreground-base px-3 py-1.5 font-medium">{variant.name}</td>
                    <td className="text-foreground-muted px-3 py-1.5 font-mono text-xs">
                      {variant.code || '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatMoney(Number(variant.price ?? 0))}
                    </td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${variant.isActive === false ? 'bg-background-tertiary text-foreground-muted' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}
                      >
                        {variant.isActive === false ? 'Đã lưu trữ' : 'Đang bán'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AppDialog
        open={isEditOpen}
        onOpenChange={(open) => {
          if (!open) setIsEditOpen(false);
        }}
        title="Sửa dịch vụ"
        description="Cập nhật thông tin dịch vụ và bảng giá."
        maxWidth="3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsEditOpen(false)}
              className={uiButtonSecondaryClass}
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={
                updateMutation.isPending ||
                imageUploading ||
                !draft.name.trim() ||
                !draft.price ||
                Number(draft.price) < 0
              }
              onClick={() => updateMutation.mutate()}
              className={uiButtonPrimaryClass}
            >
              {updateMutation.isPending && <Loader2 className="animate-spin" size={15} />} Lưu thay
              đổi
            </button>
          </>
        }
      >
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            Tên dịch vụ
            <input
              value={draft.name}
              onChange={(event) =>
                setDraft((current) => ({ ...current, name: event.target.value }))
              }
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Mã dịch vụ
            <input
              value={draft.code}
              onChange={(event) =>
                setDraft((current) => ({ ...current, code: event.target.value }))
              }
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Giá bán
            <input
              type="number"
              min="0"
              value={draft.price}
              onChange={(event) =>
                setDraft((current) => ({ ...current, price: event.target.value }))
              }
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Thời lượng (phút)
            <input
              type="number"
              min="0"
              value={draft.durationMinutes}
              onChange={(event) =>
                setDraft((current) => ({ ...current, durationMinutes: event.target.value }))
              }
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Đơn vị
            <input
              value={draft.unit}
              onChange={(event) =>
                setDraft((current) => ({ ...current, unit: event.target.value }))
              }
              className={`${uiInputClass} mt-1`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Giá vốn
            <input
              type="number"
              min="0"
              value={draft.costPrice}
              onChange={(event) =>
                setDraft((current) => ({ ...current, costPrice: event.target.value }))
              }
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            VAT (%)
            <input
              type="number"
              min="0"
              value={draft.vat}
              onChange={(event) => setDraft((current) => ({ ...current, vat: event.target.value }))}
              className={`${uiInputClass} mt-1 tabular-nums`}
            />
          </label>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold">
            Danh mục
            <select
              value={draft.categoryId}
              onChange={(event) =>
                setDraft((current) => ({ ...current, categoryId: event.target.value }))
              }
              className={`${uiSelectClass} mt-1`}
            >
              <option value="">Không chọn danh mục</option>
              {Array.isArray(categories) &&
                categories.map((category: any) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            <span>Ảnh dịch vụ</span>
            <div className="border-border bg-background-tertiary/50 mt-1 flex items-center gap-3 rounded-xl border border-dashed p-3">
              {draft.image ? (
                <Image
                  src={draft.image}
                  alt={draft.name || 'Ảnh dịch vụ'}
                  width={64}
                  height={64}
                  unoptimized
                  className="h-16 w-16 rounded-lg object-cover"
                />
              ) : (
                <div className="bg-background-secondary text-foreground-muted flex h-16 w-16 items-center justify-center rounded-lg">
                  <ImagePlus size={22} />
                </div>
              )}
              <label className="border-border bg-background-secondary text-foreground-base hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={imageUploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadImage(file);
                  }}
                />
              </label>
            </div>
          </div>
          <label className="text-foreground-secondary min-w-0 text-[12.5px] font-semibold md:col-span-2">
            Mô tả
            <textarea
              value={draft.description}
              onChange={(event) =>
                setDraft((current) => ({ ...current, description: event.target.value }))
              }
              className={`${uiTextareaClass} mt-1 min-h-24`}
            />
          </label>
        </div>
      </AppDialog>
    </PageContainer>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-foreground-muted text-xs">{label}</div>
      <div className="text-foreground-base mt-1 text-[13.5px] font-medium tabular-nums">
        {value}
      </div>
    </div>
  );
}
