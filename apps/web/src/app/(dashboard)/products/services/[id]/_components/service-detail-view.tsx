'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Clock3, ImagePlus, Loader2, Pencil, Trash2, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/PageLayout'
import { confirmDialog } from '@/components/ui/confirmation-provider'
import { useAuthorization } from '@/hooks/useAuthorization'
import { uploadApi } from '@/lib/api'
import { inventoryApi } from '@/lib/api/inventory.api'

type ServiceDraft = {
  name: string
  code: string
  price: string
  costPrice: string
  vat: string
  unit: string
  categoryId: string
  description: string
  durationMinutes: string
  image: string
}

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
}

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
  }
}

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`
}

export function ServiceDetailView({ serviceId }: { serviceId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization()
  const canRead = hasAnyPermission(['service.read'])
  const canUpdate = hasAnyPermission(['service.update'])
  const canDelete = hasAnyPermission(['service.delete'])
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [draft, setDraft] = useState<ServiceDraft>(emptyDraft)
  const [imageUploading, setImageUploading] = useState(false)

  const serviceQuery = useQuery({
    queryKey: ['service-detail', serviceId],
    queryFn: () => inventoryApi.getService(serviceId),
    enabled: canRead,
  })
  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories'],
    queryFn: () => inventoryApi.getCategories(),
    enabled: isEditOpen,
  })
  const service = serviceQuery.data?.data
  const categories = categoriesQuery.data?.data ?? categoriesQuery.data ?? []

  useEffect(() => {
    if (service) setDraft(toDraft(service))
  }, [service])

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard')
  }, [authLoading, canRead, router])

  const updateMutation = useMutation({
    mutationFn: () => inventoryApi.updateService(serviceId, {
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
      toast.success('Đã cập nhật dịch vụ')
      queryClient.invalidateQueries({ queryKey: ['service-detail', serviceId] })
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] })
      setIsEditOpen(false)
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể cập nhật dịch vụ'),
  })

  const deleteMutation = useMutation({
    mutationFn: () => inventoryApi.deleteService(serviceId),
    onSuccess: () => {
      toast.success('Đã lưu trữ dịch vụ')
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] })
      router.push('/products/services')
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể lưu trữ dịch vụ'),
  })

  const handleDelete = async () => {
    if (service && await confirmDialog(`Lưu trữ dịch vụ "${service.name}"?`)) deleteMutation.mutate()
  }

  const uploadImage = async (file: File) => {
    setImageUploading(true)
    try {
      const image = await uploadApi.uploadImage(file, {
        scope: 'services',
        ownerType: 'SERVICE',
        ownerId: serviceId,
        fieldName: 'image',
        displayName: draft.name || service?.name || 'service',
      })
      setDraft((current) => ({ ...current, image }))
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh')
    } finally {
      setImageUploading(false)
    }
  }

  if (authLoading || !canRead) return null
  if (serviceQuery.isLoading) return <div className="flex h-40 items-center justify-center text-foreground-muted"><Loader2 className="animate-spin" size={22} /></div>
  if (!service) return <div className="p-6 text-center text-error">Không tìm thấy dịch vụ</div>

  const duration = service.durationMinutes ?? service.duration

  return (
    <PageContainer maxWidth="full" className="overflow-auto p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/products/services" className="inline-flex items-center gap-2 text-sm text-foreground-muted transition-colors hover:text-primary-500">
          <ArrowLeft size={16} /> Dịch vụ
        </Link>
        <div className="flex items-center gap-2">
          {canUpdate && <button type="button" onClick={() => setIsEditOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:border-primary-500/60"><Pencil size={15} /> Sửa</button>}
          {canDelete && service.isActive !== false && <button type="button" onClick={() => void handleDelete()} disabled={deleteMutation.isPending} className="inline-flex h-9 items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 text-sm font-medium text-error hover:bg-error/20 disabled:opacity-50"><Trash2 size={15} /> Xóa</button>}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
        <section className="rounded-2xl border border-border bg-background-secondary p-5">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-background">
            {service.image ? <Image src={service.image} alt={service.name} width={500} height={500} unoptimized className="h-full w-full object-cover" /> : <Clock3 size={48} className="text-foreground-muted/50" />}
          </div>
          <h1 className="mt-4 text-xl font-bold">{service.name}</h1>
          <p className="mt-1 font-mono text-xs text-foreground-muted">{service.code || 'Không có mã'}</p>
          <span className={`mt-4 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${service.isActive === false ? 'bg-foreground-muted/10 text-foreground-muted' : 'bg-emerald-500/10 text-emerald-600'}`}>{service.isActive === false ? 'Đã lưu trữ' : 'Đang bán'}</span>
        </section>

        <section className="rounded-2xl border border-border bg-background-secondary p-5">
          <h2 className="text-base font-semibold">Thông tin dịch vụ</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <InfoItem label="Giá bán" value={formatMoney(Number(service.price ?? service.basePrice ?? 0))} />
            <InfoItem label="Giá vốn" value={service.costPrice == null ? '—' : formatMoney(Number(service.costPrice))} />
            <InfoItem label="Thời lượng" value={duration ? `${duration} phút` : '—'} />
            <InfoItem label="Đơn vị" value={service.unit || 'lần'} />
            <InfoItem label="VAT" value={`${Number(service.vat ?? 0)}%`} />
            <InfoItem label="Tồn kho" value="Không áp dụng" />
          </div>
          <div className="mt-5 border-t border-border pt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">Mô tả</div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-foreground-secondary">{service.description || 'Chưa có mô tả'}</p>
          </div>
        </section>
      </div>

      {Array.isArray(service.variants) && service.variants.length > 0 && (
        <section className="rounded-2xl border border-border bg-background-secondary p-5">
          <h2 className="text-base font-semibold">Phiên bản dịch vụ</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-foreground-muted"><tr><th className="px-3 py-3">Tên</th><th className="px-3 py-3">Mã</th><th className="px-3 py-3">Giá</th><th className="px-3 py-3">Trạng thái</th></tr></thead>
              <tbody className="divide-y divide-border/60">{service.variants.map((variant: any) => <tr key={variant.id}><td className="px-3 py-3 font-medium">{variant.name}</td><td className="px-3 py-3 font-mono text-xs text-foreground-muted">{variant.code || '—'}</td><td className="px-3 py-3">{formatMoney(Number(variant.price ?? 0))}</td><td className="px-3 py-3">{variant.isActive === false ? 'Đã lưu trữ' : 'Đang bán'}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}

      {isEditOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-background-secondary p-5 shadow-xl">
        <div className="mb-5 flex items-start justify-between"><div><h2 className="text-lg font-semibold">Sửa dịch vụ</h2><p className="text-sm text-foreground-muted">Cập nhật thông tin dịch vụ và bảng giá.</p></div><button type="button" onClick={() => setIsEditOpen(false)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-foreground-muted hover:bg-background" title="Đóng" aria-label="Đóng"><X size={16} /></button></div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm md:col-span-2">Tên dịch vụ<input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Mã dịch vụ<input value={draft.code} onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Giá bán<input type="number" min="0" value={draft.price} onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Thời lượng (phút)<input type="number" min="0" value={draft.durationMinutes} onChange={(event) => setDraft((current) => ({ ...current, durationMinutes: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Đơn vị<input value={draft.unit} onChange={(event) => setDraft((current) => ({ ...current, unit: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Giá vốn<input type="number" min="0" value={draft.costPrice} onChange={(event) => setDraft((current) => ({ ...current, costPrice: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">VAT (%)<input type="number" min="0" value={draft.vat} onChange={(event) => setDraft((current) => ({ ...current, vat: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="text-sm">Danh mục<select value={draft.categoryId} onChange={(event) => setDraft((current) => ({ ...current, categoryId: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3"><option value="">Không chọn danh mục</option>{Array.isArray(categories) && categories.map((category: any) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <div className="text-sm md:col-span-2"><span>Ảnh dịch vụ</span><div className="mt-1 flex items-center gap-3 rounded-lg border border-dashed border-border bg-background p-3">{draft.image ? <Image src={draft.image} alt={draft.name || 'Ảnh dịch vụ'} width={64} height={64} unoptimized className="h-16 w-16 rounded-lg object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-background-secondary text-foreground-muted"><ImagePlus size={22} /></div>}<label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold hover:border-primary-500/60"><ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}<input type="file" accept="image/*" className="hidden" disabled={imageUploading} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadImage(file) }} /></label></div></div>
          <label className="text-sm md:col-span-2">Mô tả<textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} className="mt-1 min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
        </div>
        <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setIsEditOpen(false)} className="h-10 rounded-lg border border-border px-4 text-sm">Hủy</button><button type="button" disabled={updateMutation.isPending || imageUploading || !draft.name.trim() || !draft.price || Number(draft.price) < 0} onClick={() => updateMutation.mutate()} className="btn-primary inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm disabled:opacity-50">{updateMutation.isPending && <Loader2 className="animate-spin" size={15} />} Lưu thay đổi</button></div>
      </div></div>}
    </PageContainer>
  )
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return <div><div className="text-xs text-foreground-muted">{label}</div><div className="mt-1 font-medium">{value}</div></div>
}
