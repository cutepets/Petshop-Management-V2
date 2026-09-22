'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2, Minus, PackagePlus, Plus, RefreshCw, Search, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  DataListColumnPanel,
  DataListShell,
  DataListToolbar,
  toolbarSelectClass,
  useDataListCore,
} from '@petshop/ui/data-list'
import { PageContainer } from '@/components/layout/PageLayout'
import { useAuthorization } from '@/hooks/useAuthorization'
import { uploadApi } from '@/lib/api'
import { comboApi, type ComboComponentPayload } from '@/lib/api/combo.api'
import type { ComboImportMode, ComboImportPreviewResult } from '@/lib/api/combo.api'
import { inventoryApi } from '@/lib/api/inventory.api'
import { extractPriceBooks, PRICE_BOOK_QUERY_KEY } from '@/lib/price-books'
import { ImageCell } from './product-list.cells'
import { CatalogExcelActionMenu } from '@/components/catalog/CatalogExcelActionMenu'
import { CatalogExcelImportModal } from '@/components/catalog/CatalogExcelImportModal'
import {
  downloadComboTemplate,
  exportComboWorkbook,
  parseComboExcel,
  type ParsedComboExcel,
} from '@/lib/catalog-excel/combo-excel'

type DraftComponent = ComboComponentPayload & { key: string }
type ProductChoice = {
  key: string
  product: any
  variant?: any
  productId: string
  productVariantId?: string
}
type ComboColumn = 'image' | 'code' | 'name' | 'price' | 'availability' | 'status'

const COMBO_COLUMNS: Array<{ id: ComboColumn; label: string }> = [
  { id: 'image', label: 'Ảnh' },
  { id: 'code', label: 'Mã Combo' },
  { id: 'name', label: 'Combo' },
  { id: 'price', label: 'Giá bán' },
  { id: 'availability', label: 'Tồn có thể bán' },
  { id: 'status', label: 'Trạng thái' },
]

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`
}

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

function extractProducts(response: any): any[] {
  if (Array.isArray(response?.data)) return response.data
  if (Array.isArray(response?.items)) return response.items
  return Array.isArray(response) ? response : []
}

function productPrice(product: any, variantId?: string, priceBookId?: string) {
  const variant = product?.variants?.find((item: any) => item.id === variantId)
  const source = variant ?? product
  const priceBooks = parsePriceBookPrices(source?.priceBookPrices)
  const price = priceBookId ? priceBooks[priceBookId] : undefined
  return Number(price ?? source?.price ?? source?.basePrice ?? product?.price ?? 0)
}

function productLabel(product: any) {
  return [product?.name, product?.sku].filter(Boolean).join(' · ')
}

function choiceLabel(choice: ProductChoice) {
  if (!choice.variant) return productLabel(choice.product)
  return [
    choice.product?.name,
    choice.variant.name || choice.variant.variantLabel || choice.variant.sku,
  ]
    .filter(Boolean)
    .join(' · ')
}

function choiceSearchText(choice: ProductChoice) {
  return [
    choice.product?.name,
    choice.product?.sku,
    choice.product?.barcode,
    choice.variant?.name,
    choice.variant?.variantLabel,
    choice.variant?.sku,
    choice.variant?.barcode,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

function ProductSearchBox({
  choices,
  onSelect,
  placeholder = 'Tìm và chọn phiên bản cuối...',
}: {
  choices: ProductChoice[]
  onSelect: (choice: ProductChoice) => void
  placeholder?: string
}) {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const matches = normalizedQuery
    ? choices.filter((choice) => choiceSearchText(choice).includes(normalizedQuery)).slice(0, 10)
    : []

  return (
    <div className="relative">
      <Search
        size={16}
        className="text-foreground-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
      />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={placeholder}
        className="border-border bg-background focus:border-primary-500 h-10 w-full rounded-lg border pl-9 pr-3 text-sm outline-none"
      />
      {matches.length > 0 && (
        <div className="border-border bg-background-secondary absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-y-auto rounded-lg border p-1 shadow-xl">
          {matches.map((choice) => (
            <button
              type="button"
              key={choice.key}
              onClick={() => {
                onSelect(choice)
                setQuery('')
              }}
              className="hover:bg-background flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{choiceLabel(choice)}</span>
                <span className="text-foreground-muted block truncate text-xs">
                  {choice.variant?.sku || choice.product?.sku || 'Không có SKU'} ·{' '}
                  {choice.variant?.unitLabel || choice.product?.unit || 'cái'}
                </span>
              </span>
              <span className="text-foreground-muted shrink-0 text-xs">
                {formatMoney(productPrice(choice.product, choice.productVariantId))}
              </span>
            </button>
          ))}
        </div>
      )}
      {normalizedQuery && matches.length === 0 && (
        <div className="border-border bg-background-secondary text-foreground-muted absolute left-0 right-0 top-[calc(100%+4px)] z-30 rounded-lg border p-3 text-xs shadow-xl">
          Không tìm thấy phiên bản sản phẩm đang bán.
        </div>
      )}
    </div>
  )
}

export function ComboCatalog() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization()
  const canRead = hasAnyPermission(['combo.read'])
  const canCreate = hasAnyPermission(['combo.create'])
  const canImport = hasAnyPermission(['combo.create', 'combo.update'])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [showCreate, setShowCreate] = useState(false)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [fallbackPrice, setFallbackPrice] = useState('')
  const [priceBookPrices, setPriceBookPrices] = useState<Record<string, number>>({})
  const [image, setImage] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const [components, setComponents] = useState<DraftComponent[]>([])
  const [showExcelImport, setShowExcelImport] = useState(false)

  const dataListState = useDataListCore<ComboColumn, 'status'>({
    initialColumnOrder: COMBO_COLUMNS.map((column) => column.id),
    storageKey: 'combo-list-columns-v2',
  })
  const { columnOrder, visibleColumns, orderedVisibleColumns, draggingColumnId } = dataListState

  const combosQuery = useQuery({
    queryKey: ['combos', search],
    queryFn: () => comboApi.list({ q: search || undefined, includeInactive: true }),
    enabled: canRead,
  })
  const productsQuery = useQuery({
    queryKey: ['combo-product-options'],
    queryFn: () => inventoryApi.getProducts({ limit: 200, saleStatus: 'active' }),
    enabled: showCreate,
  })
  const priceBooksQuery = useQuery({
    queryKey: PRICE_BOOK_QUERY_KEY,
    queryFn: () => inventoryApi.getPriceBooks(),
    enabled: showCreate,
  })
  const products = useMemo(() => extractProducts(productsQuery.data), [productsQuery.data])
  const productChoices = useMemo<ProductChoice[]>(
    () =>
      products.flatMap((product) => {
        const variants = (product.variants ?? []).filter(
          (variant: any) => variant.isActive !== false && !variant.deletedAt,
        )
        if (variants.length === 0) {
          return [{ key: `${product.id}:base`, product, productId: product.id }]
        }
        return variants.map((variant: any) => ({
          key: `${product.id}:${variant.id}`,
          product,
          variant,
          productId: product.id,
          productVariantId: variant.id,
        }))
      }),
    [products],
  )
  const priceBooks = useMemo(
    () =>
      extractPriceBooks(priceBooksQuery.data).filter(
        (priceBook: any) => priceBook.isActive !== false,
      ),
    [priceBooksQuery.data],
  )
  const retailPriceBook =
    priceBooks.find((priceBook: any) => /lẻ|retail/i.test(priceBook.name ?? '')) ?? priceBooks[0]
  const combos = useMemo(
    () =>
      (combosQuery.data?.items ?? []).filter((combo: any) => {
        if (status === 'active') return combo.isActive !== false
        if (status === 'inactive') return combo.isActive === false
        return true
      }),
    [combosQuery.data?.items, status],
  )
  const availabilityListQuery = useQuery({
    queryKey: ['combo-availability-list', combos.map((combo: any) => combo.id)],
    queryFn: async () => {
      const entries = await Promise.all(
        combos
          .filter((combo: any) => combo.isActive !== false && combo.versions?.[0])
          .map(async (combo: any) => [combo.id, await comboApi.availability(combo.id)] as const),
      )
      return Object.fromEntries(entries) as Record<string, { availableCombos?: number }>
    },
    enabled: canRead && combos.length > 0,
  })

  useEffect(() => {
    if (priceBooks.length === 0) return
    setPriceBookPrices((current) => {
      const next = { ...current }
      let changed = false
      for (const priceBook of priceBooks) {
        if (next[priceBook.id] === undefined) {
          next[priceBook.id] = 0
          changed = true
        }
      }
      return changed ? next : current
    })
  }, [priceBooks])

  const resetForm = () => {
    setCode('')
    setName('')
    setDescription('')
    setIsActive(true)
    setFallbackPrice('')
    setPriceBookPrices({})
    setImage('')
    setComponents([])
  }

  const addComponent = (choice: ProductChoice) => {
    setComponents((current) => {
      const existing = current.find(
        (component) =>
          component.productId === choice.productId &&
          component.productVariantId === choice.productVariantId,
      )
      if (existing) {
        return current.map((component) =>
          component.key === existing.key
            ? { ...component, quantity: component.quantity + 1 }
            : component,
        )
      }
      return [
        ...current,
        {
          key: `component-${Date.now()}-${choice.key}`,
          productId: choice.productId,
          productVariantId: choice.productVariantId,
          quantity: 1,
        },
      ]
    })
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      const basePrice = retailPriceBook
        ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
        : Number(fallbackPrice)
      const combo = await comboApi.create({
        code,
        name,
        description: description.trim() || undefined,
        image: image || undefined,
        isActive,
      })
      await comboApi.createVersion(combo.id, {
        basePrice,
        priceBookPrices: priceBooks.length > 0 ? JSON.stringify(priceBookPrices) : undefined,
        components: components.map(({ key: _key, ...component }) => ({
          ...component,
          productVariantId: component.productVariantId || undefined,
        })),
      })
      return combo
    },
    onSuccess: () => {
      toast.success('Đã tạo Combo')
      queryClient.invalidateQueries({ queryKey: ['combos'] })
      setShowCreate(false)
      resetForm()
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể tạo Combo'),
  })

  const updateComponent = (key: string, patch: Partial<DraftComponent>) =>
    setComponents((current) =>
      current.map((component) => (component.key === key ? { ...component, ...patch } : component)),
    )
  const fixedTotal = useMemo(
    () =>
      components.reduce(
        (total, component) =>
          total +
          productPrice(
            products.find((product) => product.id === component.productId),
            component.productVariantId,
            retailPriceBook?.id,
          ) *
            Number(component.quantity || 0),
        0,
      ),
    [components, products, retailPriceBook?.id],
  )
  const comboPrice = retailPriceBook
    ? Number(priceBookPrices[retailPriceBook.id] ?? 0)
    : Number(fallbackPrice || 0)
  const priceDifference = comboPrice - fixedTotal
  const hasValidPrices =
    priceBooks.length > 0
      ? priceBooks.every(
          (priceBook: any) =>
            Number.isFinite(Number(priceBookPrices[priceBook.id])) &&
            Number(priceBookPrices[priceBook.id]) >= 0,
        )
      : Number.isFinite(Number(fallbackPrice)) && Number(fallbackPrice) >= 0
  const totalComponentQuantity = components.reduce(
    (total, component) => total + Number(component.quantity || 0),
    0,
  )
  const canSave = Boolean(
    code.trim() &&
    name.trim() &&
    components.length > 0 &&
    hasValidPrices &&
    totalComponentQuantity >= 2 &&
    components.every((component) => component.productId && component.quantity > 0),
  )

  const exportCombos = async () => {
    try {
      const result = await comboApi.exportExcel({ includeInactive: status !== 'active' })
      await exportComboWorkbook(result?.data?.rows ?? [], result?.data?.components ?? [])
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể xuất Excel Combo.')
    }
  }

  const requestComboPreview = async (mode: ComboImportMode, payload: ParsedComboExcel) => {
    const result = await comboApi.previewExcelImport({ mode, ...payload })
    return result.data as ComboImportPreviewResult
  }

  const commitComboImport = async (mode: ComboImportMode, payload: ParsedComboExcel) => {
    const result = await comboApi.commitExcelImport({ mode, ...payload })
    return { message: result.message }
  }

  if (!authLoading && !canRead) {
    router.replace('/dashboard')
    return null
  }

  return (
    <PageContainer maxWidth="full" variant="data-list" className="overflow-auto py-1">
      <DataListShell>
        <DataListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm kiếm Combo..."
          filterSlot={
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className={toolbarSelectClass}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang kích hoạt</option>
              <option value="inactive">Đã lưu trữ</option>
            </select>
          }
          columnPanelContent={
            <DataListColumnPanel
              columns={COMBO_COLUMNS}
              columnOrder={columnOrder}
              visibleColumns={visibleColumns}
              draggingColumnId={draggingColumnId}
              onToggle={(id) => dataListState.toggleColumn(id as ComboColumn)}
              onReorder={(sourceId, targetId) =>
                dataListState.reorderColumn(sourceId as ComboColumn, targetId as ComboColumn)
              }
              onDragStart={(id) => dataListState.setDraggingColumnId(id as ComboColumn)}
              onDragEnd={() => dataListState.setDraggingColumnId(null)}
            />
          }
          extraActions={
            <div className="flex flex-wrap items-center gap-2">
              <CatalogExcelActionMenu
                canImport={canImport}
                onExport={exportCombos}
                onTemplate={downloadComboTemplate}
                onImport={() => setShowExcelImport(true)}
              />
              <button
                type="button"
                onClick={() => combosQuery.refetch()}
                className="border-border bg-background-secondary text-foreground-muted hover:border-primary-500/60 inline-flex h-11 w-11 items-center justify-center rounded-xl border"
                title="Làm mới"
                aria-label="Làm mới danh sách Combo"
              >
                <RefreshCw size={16} />
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="btn-primary inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
                >
                  <Plus size={16} /> Tạo Combo
                </button>
              )}
            </div>
          }
        />

        <div className="border-border/70 bg-background-secondary overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead className="bg-background text-foreground-muted text-xs uppercase">
              <tr>
                {orderedVisibleColumns.map((columnId) => (
                  <th key={columnId} className="whitespace-nowrap px-3 py-3">
                    {COMBO_COLUMNS.find((column) => column.id === columnId)?.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border/60 divide-y">
              {combosQuery.isLoading ? (
                <tr>
                  <td colSpan={orderedVisibleColumns.length} className="px-4 py-10 text-center">
                    <Loader2 className="mx-auto animate-spin" size={20} />
                  </td>
                </tr>
              ) : combos.length === 0 ? (
                <tr>
                  <td
                    colSpan={orderedVisibleColumns.length}
                    className="text-foreground-muted px-4 py-10 text-center"
                  >
                    Chưa có Combo
                  </td>
                </tr>
              ) : (
                combos.map((combo: any) => {
                  const version = combo.versions?.[0]
                  return (
                    <tr key={combo.id} className="hover:bg-background/70">
                      {orderedVisibleColumns.map((columnId) => {
                        switch (columnId) {
                          case 'image':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                <ImageCell image={combo.image} />
                              </td>
                            )
                          case 'code':
                            return (
                              <td key={columnId} className="px-3 py-2.5 font-mono text-xs">
                                {combo.code}
                              </td>
                            )
                          case 'name':
                            return (
                              <td
                                key={columnId}
                                className="min-w-[260px] px-3 py-2.5 font-semibold"
                              >
                                <Link
                                  href={`/products/combos/${combo.id}`}
                                  className="hover:text-primary-500 block truncate transition-colors"
                                >
                                  {combo.name}
                                </Link>
                              </td>
                            )
                          case 'price':
                            return (
                              <td key={columnId} className="whitespace-nowrap px-3 py-2.5">
                                {version ? formatMoney(Number(version.basePrice ?? 0)) : '—'}
                              </td>
                            )
                          case 'availability':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                {version
                                  ? availabilityListQuery.isLoading
                                    ? '...'
                                    : (availabilityListQuery.data?.[combo.id]?.availableCombos ??
                                      '—')
                                  : '—'}
                              </td>
                            )
                          case 'status':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${combo.isActive === false ? 'bg-foreground-muted/10 text-foreground-muted' : 'bg-emerald-500/10 text-emerald-600'}`}
                                >
                                  {combo.isActive === false ? 'Ngừng bán' : 'Có thể bán'}
                                </span>
                              </td>
                            )
                        }
                      })}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </DataListShell>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="border-border bg-background-secondary max-h-[94vh] w-full max-w-6xl overflow-y-auto rounded-2xl border p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold">Tạo Combo</h2>
                <p className="text-foreground-muted text-sm">
                  Cấu hình giá, ảnh và thành phần của gói.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-foreground-muted hover:bg-background inline-flex h-8 w-8 items-center justify-center rounded-lg"
                title="Đóng"
                aria-label="Đóng"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm">
                Mã Combo
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                  placeholder="COMBO-001"
                />
              </label>
              <label className="text-sm">
                Tên Combo
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                  placeholder="Gói chăm sóc cơ bản"
                />
              </label>
              <label className="text-sm md:col-span-2">
                Mô tả
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className="border-border bg-background mt-1 min-h-20 w-full rounded-lg border px-3 py-2"
                  placeholder="Mô tả ngắn về gói Combo"
                />
              </label>
              <div className="text-sm md:col-span-2">
                <span>Ảnh Combo</span>
                <div className="border-border bg-background mt-1 flex items-center gap-3 rounded-lg border border-dashed p-3">
                  {image ? (
                    <Image
                      src={image}
                      alt="Ảnh Combo"
                      width={72}
                      height={72}
                      unoptimized
                      className="h-[72px] w-[72px] rounded-lg object-cover"
                    />
                  ) : (
                    <div className="bg-background-secondary text-foreground-muted flex h-[72px] w-[72px] items-center justify-center rounded-lg">
                      <ImagePlus size={24} />
                    </div>
                  )}
                  <label className="border-border hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                    <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={imageUploading}
                      onChange={async (event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (!file) return
                        setImageUploading(true)
                        try {
                          setImage(
                            await uploadApi.uploadImage(file, {
                              scope: 'combos',
                              ownerType: 'COMBO',
                              ownerId: 'new-combo',
                              fieldName: 'image',
                              displayName: name || 'combo',
                            }),
                          )
                        } catch (error: any) {
                          toast.error(error?.message || 'Không thể tải ảnh')
                        } finally {
                          setImageUploading(false)
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-sm md:col-span-2">
                <span
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${isActive ? 'bg-primary-500' : 'bg-border'}`}
                >
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(event) => setIsActive(event.target.checked)}
                    className="sr-only"
                    role="switch"
                    aria-checked={isActive}
                  />
                  <span
                    aria-hidden
                    className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform ${isActive ? 'translate-x-5' : ''}`}
                  />
                </span>
                <span>
                  <span className="block font-medium">{isActive ? 'Có thể bán' : 'Ngừng bán'}</span>
                  <span className="text-foreground-muted block text-xs">
                    Cho phép Combo xuất hiện trong các luồng bán hàng.
                  </span>
                </span>
              </label>
            </div>

            <div className="border-border mt-5 border-t pt-4">
              <div className="mb-3">
                <h3 className="font-semibold">Bảng giá Combo</h3>
                <p className="text-foreground-muted text-xs">
                  Mỗi bảng giá có một giá riêng; giá bán cơ bản dùng bảng giá bán lẻ.
                </p>
              </div>
              {priceBooks.length > 0 ? (
                <div className="grid gap-3 md:grid-cols-3">
                  {priceBooks.map((priceBook: any) => (
                    <label key={priceBook.id} className="text-sm">
                      {priceBook.name}
                      <input
                        type="number"
                        min="0"
                        value={priceBookPrices[priceBook.id] ?? 0}
                        onChange={(event) =>
                          setPriceBookPrices((current) => ({
                            ...current,
                            [priceBook.id]: Math.max(0, Number(event.target.value) || 0),
                          }))
                        }
                        className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <label className="text-sm">
                  Giá bán cơ bản
                  <input
                    type="number"
                    min="0"
                    value={fallbackPrice}
                    onChange={(event) => setFallbackPrice(event.target.value)}
                    className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                  />
                </label>
              )}
            </div>

            <div className="border-border mt-5 border-t pt-4">
              <div className="mb-3">
                <h3 className="font-semibold">Chọn sản phẩm</h3>
              </div>
              <ProductSearchBox choices={productChoices} onSelect={addComponent} />
              {productsQuery.isLoading && (
                <p className="text-foreground-muted mt-2 text-xs">
                  Đang tải danh sách phiên bản sản phẩm...
                </p>
              )}
              <div className="border-border bg-background mt-3 overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead className="border-border bg-background-secondary text-foreground-muted border-b text-xs uppercase">
                    <tr>
                      <th className="w-12 px-3 py-3">#</th>
                      <th className="min-w-[320px] px-3 py-3">Sản phẩm</th>
                      <th className="w-28 px-3 py-3">ĐVT</th>
                      <th className="w-40 px-3 py-3">Số lượng</th>
                      <th className="w-32 px-3 py-3 text-right">Đơn giá</th>
                      <th className="w-28 px-3 py-3 text-right">Chiết khấu</th>
                      <th className="w-36 px-3 py-3 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {components.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="text-foreground-muted px-4 py-10 text-center text-xs"
                        >
                          Tìm và chọn phiên bản sản phẩm để thêm vào Combo.
                        </td>
                      </tr>
                    ) : (
                      components.map((component, index) => {
                        const choice = productChoices.find(
                          (item) =>
                            item.productId === component.productId &&
                            item.productVariantId === component.productVariantId,
                        )
                        const product =
                          choice?.product ??
                          products.find((item) => item.id === component.productId)
                        const unitPrice = productPrice(
                          product,
                          component.productVariantId,
                          retailPriceBook?.id,
                        )
                        const lineTotal = unitPrice * Number(component.quantity || 0)
                        return (
                          <tr key={component.key}>
                            <td className="text-foreground-muted px-3 py-3">{index + 1}</td>
                            <td className="px-3 py-2">
                              <div className="flex min-w-0 items-center gap-3">
                                <ImageCell
                                  image={choice?.variant?.image ?? product?.image}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-semibold">
                                    {choice ? choiceLabel(choice) : productLabel(product)}
                                  </div>
                                  <div className="text-foreground-muted truncate text-xs">
                                    {choice?.variant?.sku || product?.sku || 'Không có SKU'}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setComponents((current) =>
                                      current.filter((item) => item.key !== component.key),
                                    )
                                  }
                                  className="text-foreground-muted ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-red-500/10 hover:text-red-600"
                                  title="Xóa sản phẩm"
                                  aria-label="Xóa sản phẩm"
                                >
                                  <X size={15} />
                                </button>
                              </div>
                            </td>
                            <td className="text-foreground-muted px-3 py-3">
                              {choice?.variant?.unitLabel || product?.unit || 'cái'}
                            </td>
                            <td className="px-3 py-2">
                              <div className="border-border bg-background-secondary inline-flex h-9 items-center rounded-lg border">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateComponent(component.key, {
                                      quantity: Math.max(1, component.quantity - 1),
                                    })
                                  }
                                  className="text-foreground-muted hover:text-foreground inline-flex h-8 w-8 items-center justify-center"
                                  title="Giảm số lượng"
                                  aria-label="Giảm số lượng"
                                >
                                  <Minus size={14} />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={component.quantity}
                                  onChange={(event) =>
                                    updateComponent(component.key, {
                                      quantity: Math.max(1, Number(event.target.value) || 1),
                                    })
                                  }
                                  className="border-border h-8 w-14 border-x bg-transparent text-center text-sm font-semibold outline-none"
                                  aria-label="Số lượng"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateComponent(component.key, {
                                      quantity: component.quantity + 1,
                                    })
                                  }
                                  className="text-foreground-muted hover:text-foreground inline-flex h-8 w-8 items-center justify-center"
                                  title="Tăng số lượng"
                                  aria-label="Tăng số lượng"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-medium">
                              {formatMoney(unitPrice)}
                            </td>
                            <td className="text-foreground-muted px-3 py-3 text-right">-</td>
                            <td className="px-3 py-3 text-right font-semibold">
                              {formatMoney(lineTotal)}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border-border mt-5 grid gap-3 border-t pt-4 md:grid-cols-3">
              <div className="border-border bg-background rounded-lg border p-3">
                <div className="text-foreground-muted text-xs">Tổng giá thành phần</div>
                <div className="mt-1 text-lg font-semibold">{formatMoney(fixedTotal)}</div>
              </div>
              <div className="border-border bg-background rounded-lg border p-3">
                <div className="text-foreground-muted text-xs">Giá Combo</div>
                <div className="mt-1 text-lg font-semibold">{formatMoney(comboPrice)}</div>
              </div>
              <div className="border-border bg-background rounded-lg border p-3">
                <div className="text-foreground-muted text-xs">Chênh lệch so với thành phần</div>
                <div
                  className={`mt-1 text-lg font-semibold ${priceDifference < 0 ? 'text-red-600' : 'text-emerald-600'}`}
                >
                  {priceDifference >= 0 ? '+' : ''}
                  {formatMoney(priceDifference)}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="border-border h-10 rounded-lg border px-4 text-sm"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={createMutation.isPending || imageUploading || !canSave}
                onClick={() => createMutation.mutate()}
                className="btn-primary inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm disabled:opacity-50"
              >
                {createMutation.isPending ? (
                  <Loader2 className="animate-spin" size={15} />
                ) : (
                  <PackagePlus size={15} />
                )}{' '}
                Lưu Combo
              </button>
            </div>
          </div>
        </div>
      )}

      <CatalogExcelImportModal<ParsedComboExcel>
        isOpen={showExcelImport}
        title="Nhập Combo từ Excel"
        description="File Combo gồm sheet Combos và sheet ComboComponents để quản lý thành phần."
        helperText={[
          'Mỗi Mã chính có một dòng trong sheet Combos.',
          'SKU thành phần phải khớp SKU sản phẩm hoặc SKU biến thể đang hoạt động.',
          'Tổng số lượng thành phần của mỗi Combo phải từ 2.',
        ]}
        onClose={() => setShowExcelImport(false)}
        parseFile={parseComboExcel}
        requestPreview={requestComboPreview}
        commit={commitComboImport}
        onSuccess={() => {
          void combosQuery.refetch()
        }}
      />
    </PageContainer>
  )
}
