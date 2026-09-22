'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Boxes, History, Loader2, Package, Pencil, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/PageLayout'
import { confirmDialog } from '@/components/ui/confirmation-provider'
import { useAuthorization } from '@/hooks/useAuthorization'
import { comboApi } from '@/lib/api/combo.api'
import { inventoryApi } from '@/lib/api/inventory.api'
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books'
import { ComboEditorModal } from '../../../_components/combo-editor-modal'

function parsePriceBookPrices(value: unknown): Record<string, number> {
  if (!value) return {}
  if (typeof value === 'object') return value as Record<string, number>
  if (typeof value !== 'string') return {}
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`
}

function orderStatusLabel(status?: string) {
  if (status === 'COMPLETED') return 'Hoàn tất'
  if (status === 'CANCELLED') return 'Đã hủy'
  if (status === 'PROCESSING') return 'Đang xử lý'
  return status || 'Đang xử lý'
}

function getPriceBookEntries(version: any, priceBooks: any[]) {
  const values = parsePriceBookPrices(version?.priceBookPrices)
  const knownEntries = priceBooks.map((priceBook) => ({
    id: priceBook.id,
    name: priceBook.name,
    value: Number(values[priceBook.id] ?? 0),
  }))
  if (knownEntries.length > 0) return knownEntries
  return Object.entries(values).map(([id, value]) => ({ id, name: id, value: Number(value) }))
}

function getComponentPrice(component: any, priceBookId?: string) {
  const source = component.productVariant ?? component.product
  const priceBooks = parsePriceBookPrices(source?.priceBookPrices)
  return Number(priceBooks[priceBookId ?? ''] ?? source?.price ?? component.product?.price ?? 0)
}

export function ComboDetailView({ comboId }: { comboId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization()
  const canRead = hasAnyPermission(['combo.read'])
  const canUpdate = hasAnyPermission(['combo.update'])
  const canDelete = hasAnyPermission(['combo.delete'])
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'components' | 'inventory' | 'sales'>('components')

  const comboQuery = useQuery({
    queryKey: ['combo-detail', comboId],
    queryFn: () => comboApi.get(comboId),
    enabled: canRead,
  })
  const priceBooksQuery = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
    enabled: canRead,
  })
  const combo = comboQuery.data
  const versions = Array.isArray(combo?.versions) ? combo.versions : []
  const latestVersion = versions[0]
  const priceBooks = useMemo(() => extractPriceBooks(priceBooksQuery.data).filter((priceBook: any) => priceBook.isActive !== false), [priceBooksQuery.data])
  const availabilityQuery = useQuery({
    queryKey: ['combo-availability', comboId, latestVersion?.id],
    queryFn: () => comboApi.availability(comboId),
    enabled: Boolean(latestVersion && combo?.isActive !== false),
  })

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard')
  }, [authLoading, canRead, router])

  const handleDelete = async () => {
    if (!combo || !(await confirmDialog(`Xóa vĩnh viễn Combo "${combo.name}"?`))) return
    try {
      await comboApi.archive(comboId)
      toast.success('Đã xóa Combo')
      queryClient.invalidateQueries({ queryKey: ['combos'] })
      router.push('/products/combos')
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? 'Không thể xóa Combo')
    }
  }

  if (authLoading || !canRead) return null
  if (comboQuery.isLoading) return <div className="flex h-40 items-center justify-center text-foreground-muted"><Loader2 className="animate-spin" size={22} /></div>
  if (!combo) return <div className="p-6 text-center text-error">Không tìm thấy Combo</div>

  const comboStatus = combo.isActive === false ? 'Ngừng bán' : 'Có thể bán'
  const priceEntries = getPriceBookEntries(latestVersion, priceBooks)

  return (
    <PageContainer maxWidth="full" className="gap-2 overflow-auto p-2 md:p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/products/combos" className="inline-flex items-center gap-2 text-sm text-foreground-muted transition-colors hover:text-primary-500"><ArrowLeft size={16} /> Combo</Link>
        <div className="flex items-center gap-2">
          {canUpdate && <button type="button" onClick={() => setIsEditOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium hover:border-primary-500/60"><Pencil size={15} /> Sửa</button>}
          {canDelete && <button type="button" onClick={() => void handleDelete()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 text-sm font-medium text-error hover:bg-error/20"><Trash2 size={15} /> Xóa</button>}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
        <section className="flex items-center justify-center rounded-2xl border border-border bg-background-secondary p-3">
          <div className="flex aspect-square w-full max-w-[190px] items-center justify-center overflow-hidden rounded-xl border border-border bg-background">
            {combo.image ? <Image src={combo.image} alt={combo.name} width={360} height={360} unoptimized className="h-full w-full object-contain p-3" /> : <Boxes size={42} className="text-foreground-muted/50" />}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-background-secondary p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0"><h1 className="truncate text-xl font-bold">{combo.name}{combo.code && <span className="font-mono text-sm font-normal text-foreground-muted"> ({combo.code})</span>}</h1></div>
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${combo.isActive === false ? 'bg-foreground-muted/10 text-foreground-muted' : 'bg-emerald-500/10 text-emerald-600'}`}>{comboStatus}</span>
          </div>
          <h2 className="mt-3 text-base font-semibold">Thông tin Combo</h2>
          <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px]">
            <div><div className="text-xs text-foreground-muted">Bảng giá Combo</div><div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-sm md:grid-cols-3">{priceEntries.length > 0 ? priceEntries.map((entry) => <span key={entry.id} className="whitespace-nowrap">{entry.name}: <strong>{formatMoney(entry.value)}</strong></span>) : <span className="text-foreground-muted">Chưa có bảng giá</span>}</div></div>
            <div className="grid gap-2 self-start">
              <InfoItem label="Tổng tồn kho" value={latestVersion ? (availabilityQuery.isLoading ? 'Đang tải...' : `${availabilityQuery.data?.onHandCombos ?? 0}`) : '—'} />
              <InfoItem label="Có thể bán" value={latestVersion ? (availabilityQuery.isLoading ? 'Đang tải...' : `${availabilityQuery.data?.availableCombos ?? 0}`) : '—'} />
            </div>
          </div>
          <div className="mt-3 border-t border-border pt-3"><div className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">Mô tả</div><p className="mt-2 whitespace-pre-wrap text-sm text-foreground-secondary">{combo.description || 'Chưa có mô tả'}</p></div>
        </section>
      </div>

      <section className="mt-2 overflow-hidden rounded-2xl border border-border bg-background-secondary">
        <div className="flex border-b border-border">
          <button type="button" onClick={() => setActiveTab('components')} className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold ${activeTab === 'components' ? 'border-primary-500 text-primary-500' : 'border-transparent text-foreground-muted hover:text-foreground'}`}><Boxes size={15} /> Thành phần</button>
          <button type="button" onClick={() => setActiveTab('inventory')} className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold ${activeTab === 'inventory' ? 'border-primary-500 text-primary-500' : 'border-transparent text-foreground-muted hover:text-foreground'}`}><Package size={15} /> Tồn kho</button>
          <button type="button" onClick={() => setActiveTab('sales')} className={`inline-flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold ${activeTab === 'sales' ? 'border-primary-500 text-primary-500' : 'border-transparent text-foreground-muted hover:text-foreground'}`}><History size={15} /> Lịch sử bán</button>
        </div>
         {activeTab === 'components' ? <div className="p-4"><VersionCard version={latestVersion} priceBooks={priceBooks} /></div> : activeTab === 'inventory' ? <ComboInventoryTab availability={availabilityQuery.data} isLoading={availabilityQuery.isLoading} /> : <SalesHistoryTab comboId={comboId} />}
      </section>

      <ComboEditorModal isOpen={isEditOpen} mode="edit" combo={combo} onClose={() => setIsEditOpen(false)} />
    </PageContainer>
  )
}

function formatQuantity(value: unknown) {
  return Number(value ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 })
}

function ComboInventoryTab({ availability, isLoading }: { availability?: any; isLoading: boolean }) {
  if (isLoading) return <div className="flex h-48 items-center justify-center text-foreground-muted"><Loader2 className="animate-spin" size={20} /></div>

  const branches = Array.isArray(availability?.branches) ? availability.branches : []
  if (branches.length === 0) {
    return <div className="flex h-48 items-center justify-center text-sm text-foreground-muted">Chưa có dữ liệu tồn kho theo chi nhánh.</div>
  }

  return <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="border-b border-border bg-background text-xs uppercase text-foreground-muted"><tr><th className="px-5 py-3">Chi nhánh</th><th className="px-5 py-3 text-right">Tồn kho</th><th className="px-5 py-3 text-right">Có thể bán</th><th className="px-5 py-3 text-right">Đang giao dịch</th><th className="px-5 py-3 text-right">Đang về</th></tr></thead><tbody className="divide-y divide-border/60">{branches.map((branch: any) => <tr key={branch.branchId}><td className="px-5 py-3 font-semibold">{branch.branchName ?? branch.branchCode ?? branch.branchId}</td><td className="px-5 py-3 text-right font-semibold">{formatQuantity(branch.onHandCombos)}</td><td className="px-5 py-3 text-right">{formatQuantity(branch.availableCombos)}</td><td className="px-5 py-3 text-right text-foreground-muted">{formatQuantity(branch.reservedCombos)}</td><td className="px-5 py-3 text-right text-foreground-muted">0</td></tr>)}</tbody></table></div>
}

function VersionCard({ version, priceBooks }: { version: any; priceBooks: any[] }) {
  if (!version) return <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-foreground-muted">Combo chưa có phiên bản cấu hình.</div>
  const retailPriceBook = priceBooks.find((priceBook: any) => /lẻ|retail/i.test(priceBook.name ?? '')) ?? priceBooks[0]
  const components = Array.isArray(version.components) ? version.components : []
  const totalQuantity = components.reduce((total: number, component: any) => total + Number(component.quantity ?? 0), 0)
  const totalBasePrice = components.reduce((total: number, component: any) => total + getComponentPrice(component, retailPriceBook?.id) * Number(component.quantity ?? 0), 0)

  return <section><div className="mt-3 overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-border bg-background text-xs uppercase text-foreground-muted"><tr><th className="px-3 py-3">#</th><th className="px-3 py-3">Sản phẩm</th><th className="px-3 py-3">ĐVT</th><th className="px-3 py-3 text-right">Số lượng</th><th className="px-3 py-3 text-right">Đơn giá</th><th className="px-3 py-3 text-right">Thành tiền</th></tr></thead><tbody className="divide-y divide-border/60">{components.map((component: any, index: number) => { const productId = component.productId ?? component.product?.id; const productName = component.productVariant?.name ?? component.product?.name ?? '—'; const sku = component.productVariant?.sku ?? component.product?.sku; const unitPrice = getComponentPrice(component, retailPriceBook?.id); const lineTotal = unitPrice * Number(component.quantity ?? 0); return <tr key={component.id}><td className="px-3 py-3 text-foreground-muted">{index + 1}</td><td className="px-3 py-3 font-medium"><div className="flex flex-nowrap items-baseline gap-2 whitespace-nowrap">{productId ? <Link href={`/products/${productId}`} target="_blank" rel="noreferrer" className="text-primary-500 hover:underline">{productName}</Link> : productName}{sku && <span className="font-mono text-xs font-normal text-foreground-muted">· {sku}</span>}</div></td><td className="px-3 py-3 text-foreground-muted">{component.productVariant?.unitLabel ?? component.product?.unit ?? 'cái'}</td><td className="px-3 py-3 text-right font-semibold">{component.quantity}</td><td className="px-3 py-3 text-right">{formatMoney(unitPrice)}</td><td className="px-3 py-3 text-right font-semibold">{formatMoney(lineTotal)}</td></tr> })}</tbody><tfoot className="border-t border-border"><tr><td colSpan={3} className="px-3 py-3 text-right text-sm font-semibold">Tổng</td><td className="px-3 py-3 text-right text-sm font-bold">{totalQuantity}</td><td className="px-3 py-3 text-right text-sm font-semibold">Tổng giá gốc</td><td className="px-3 py-3 text-right text-sm font-bold">{formatMoney(totalBasePrice)}</td></tr></tfoot></table></div></section>
}

function SalesHistoryTab({ comboId }: { comboId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['combo-sales-history', comboId],
    queryFn: () => comboApi.salesHistory(comboId, { page: 1, limit: 50 }),
  })
  const items = Array.isArray(data?.data) ? data.data : []

  if (isLoading) return <div className="flex h-48 items-center justify-center text-foreground-muted"><Loader2 className="animate-spin" size={20} /></div>
  if (items.length === 0) return <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-foreground-muted"><History size={28} className="opacity-40" />Chưa có lịch sử bán Combo.</div>

  return <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b border-border bg-background text-xs uppercase text-foreground-muted"><tr><th className="px-5 py-3">Thời gian</th><th className="px-5 py-3">Đơn hàng</th><th className="px-5 py-3">Chi nhánh</th><th className="px-5 py-3">Nhân viên</th><th className="px-5 py-3 text-right">Số lượng</th><th className="px-5 py-3 text-right">Đơn giá</th><th className="px-5 py-3 text-right">Thành tiền</th><th className="px-5 py-3">Trạng thái</th></tr></thead><tbody className="divide-y divide-border/60">{items.map((item: any) => <tr key={item.id}><td className="px-5 py-3 text-foreground-muted">{new Date(item.order?.createdAt ?? item.createdAt).toLocaleString('vi-VN')}</td><td className="px-5 py-3">{item.order?.id ? <Link href={`/orders/${item.order.id}`} target="_blank" rel="noreferrer" className="font-semibold text-primary-500 hover:underline">{item.order.orderNumber}</Link> : '—'}</td><td className="px-5 py-3">{item.order?.branch?.name ?? '—'}</td><td className="px-5 py-3">{item.order?.staff?.fullName ?? '—'}</td><td className="px-5 py-3 text-right font-semibold">{item.quantity}</td><td className="px-5 py-3 text-right">{formatMoney(Number(item.unitPrice ?? 0))}</td><td className="px-5 py-3 text-right font-semibold">{formatMoney(Number(item.subtotal ?? 0))}</td><td className="px-5 py-3"><span className="rounded-full bg-background px-2.5 py-1 text-xs font-semibold">{orderStatusLabel(item.order?.status)}</span></td></tr>)}</tbody></table></div>
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-4 border-b border-border/60 py-1.5 last:border-b-0"><span className="text-xs text-foreground-muted">{label}</span><strong className="text-base font-semibold">{value}</strong></div>
}
