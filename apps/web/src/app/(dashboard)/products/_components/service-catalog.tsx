'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2, Plus, RefreshCw, Trash2, X } from 'lucide-react'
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
import {
  inventoryApi,
  type ServiceExcelRow,
  type ServiceImportMode,
  type ServiceImportPreviewResult,
} from '@/lib/api/inventory.api'
import { CatalogExcelActionMenu } from '@/components/catalog/CatalogExcelActionMenu'
import { CatalogExcelImportModal } from '@/components/catalog/CatalogExcelImportModal'
import {
  downloadServiceTemplate,
  exportServiceWorkbook,
  parseServiceExcel,
} from '@/lib/catalog-excel/service-excel'
import { ImageCell } from './product-list.cells'

type ServiceColumn =
  | 'image'
  | 'code'
  | 'name'
  | 'price'
  | 'duration'
  | 'unit'
  | 'inventory'
  | 'status'
  | 'actions'

const SERVICE_COLUMNS: Array<{ id: ServiceColumn; label: string }> = [
  { id: 'image', label: 'Ảnh' },
  { id: 'code', label: 'Mã dịch vụ' },
  { id: 'name', label: 'Dịch vụ' },
  { id: 'price', label: 'Giá bán' },
  { id: 'duration', label: 'Thời lượng' },
  { id: 'unit', label: 'Đơn vị' },
  { id: 'inventory', label: 'Tồn kho' },
  { id: 'status', label: 'Trạng thái' },
  { id: 'actions', label: 'Thao tác' },
]

function formatMoney(value: number) {
  return `${value.toLocaleString('vi-VN')} đ`
}

export function ServiceCatalog() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { hasAnyPermission, isLoading: authLoading } = useAuthorization()
  const canRead = hasAnyPermission(['service.read'])
  const canCreate = hasAnyPermission(['service.create'])
  const canImport = hasAnyPermission(['service.create', 'service.update'])
  const canDelete = hasAnyPermission(['service.delete'])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('active')
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [price, setPrice] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [vat, setVat] = useState('0')
  const [unit, setUnit] = useState('lần')
  const [categoryId, setCategoryId] = useState('')
  const [description, setDescription] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('')
  const [image, setImage] = useState('')
  const [imageUploading, setImageUploading] = useState(false)
  const [showExcelImport, setShowExcelImport] = useState(false)

  const dataListState = useDataListCore<ServiceColumn, 'status'>({
    initialColumnOrder: SERVICE_COLUMNS.map((column) => column.id),
    storageKey: 'service-list-columns-v1',
  })
  const { columnOrder, visibleColumns, orderedVisibleColumns, draggingColumnId } = dataListState

  const servicesQuery = useQuery({
    queryKey: ['catalog-services', search],
    queryFn: () => inventoryApi.getServices({ search: search || undefined, limit: 100 }),
    enabled: canRead,
  })
  const services = useMemo(() => {
    const rawServices = servicesQuery.data?.data ?? []
    return rawServices.filter((service: any) => {
      if (status === 'active') return service.isActive !== false
      if (status === 'inactive') return service.isActive === false
      return true
    })
  }, [servicesQuery.data?.data, status])

  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories'],
    queryFn: () => inventoryApi.getCategories(),
    enabled: showCreate,
  })
  const categories = categoriesQuery.data?.data ?? categoriesQuery.data ?? []

  const resetForm = () => {
    setName('')
    setCode('')
    setPrice('')
    setCostPrice('')
    setVat('0')
    setUnit('lần')
    setCategoryId('')
    setDescription('')
    setDurationMinutes('')
    setImage('')
  }

  const createMutation = useMutation({
    mutationFn: () =>
      inventoryApi.createService({
        name,
        code: code || undefined,
        type: 'OTHER',
        price: Number(price),
        costPrice: costPrice ? Number(costPrice) : undefined,
        vat: Number(vat) || 0,
        categoryId: categoryId || undefined,
        description: description || undefined,
        durationMinutes: durationMinutes ? Number(durationMinutes) : undefined,
        unit: unit || 'lần',
        image: image || undefined,
      }),
    onSuccess: () => {
      toast.success('Đã tạo dịch vụ')
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] })
      setShowCreate(false)
      resetForm()
    },
    onError: (error: any) => toast.error(error?.response?.data?.message ?? 'Không thể tạo dịch vụ'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => inventoryApi.deleteService(id),
    onSuccess: () => {
      toast.success('Đã lưu trữ dịch vụ')
      queryClient.invalidateQueries({ queryKey: ['catalog-services'] })
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.message ?? 'Không thể lưu trữ dịch vụ'),
  })

  useEffect(() => {
    if (!authLoading && !canRead) router.replace('/dashboard')
  }, [authLoading, canRead, router])

  const uploadImage = async (file: File) => {
    setImageUploading(true)
    try {
      const uploadedImage = await uploadApi.uploadImage(file, {
        scope: 'services',
        ownerType: 'SERVICE',
        ownerId: 'draft',
        fieldName: 'image',
        displayName: name || 'service',
      })
      setImage(uploadedImage)
    } catch (error: any) {
      toast.error(error?.message || 'Không thể tải ảnh, vui lòng thử lại')
    } finally {
      setImageUploading(false)
    }
  }

  const exportServices = async () => {
    try {
      const result = await inventoryApi.exportServices({ includeInactive: status !== 'active' })
      await exportServiceWorkbook(result?.data?.rows ?? [])
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Không thể xuất Excel dịch vụ.')
    }
  }

  const requestServicePreview = async (mode: ServiceImportMode, rows: ServiceExcelRow[]) => {
    const result = await inventoryApi.previewServiceImport({ mode, rows })
    return result.data as ServiceImportPreviewResult
  }

  const commitServiceImport = async (mode: ServiceImportMode, rows: ServiceExcelRow[]) => {
    const result = await inventoryApi.commitServiceImport({ mode, rows })
    return { message: result.message }
  }

  if (!authLoading && !canRead) return null

  return (
    <PageContainer maxWidth="full" variant="data-list" className="overflow-auto py-1">
      <DataListShell>
        <DataListToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Tìm kiếm dịch vụ..."
          filterSlot={
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className={toolbarSelectClass}
            >
              <option value="active">Đang kích hoạt</option>
              <option value="inactive">Đã lưu trữ</option>
              <option value="all">Tất cả trạng thái</option>
            </select>
          }
          columnPanelContent={
            <DataListColumnPanel
              columns={SERVICE_COLUMNS}
              columnOrder={columnOrder}
              visibleColumns={visibleColumns}
              draggingColumnId={draggingColumnId}
              onToggle={(id) => dataListState.toggleColumn(id as ServiceColumn)}
              onReorder={(sourceId, targetId) =>
                dataListState.reorderColumn(sourceId as ServiceColumn, targetId as ServiceColumn)
              }
              onDragStart={(id) => dataListState.setDraggingColumnId(id as ServiceColumn)}
              onDragEnd={() => dataListState.setDraggingColumnId(null)}
            />
          }
          extraActions={
            <div className="flex flex-wrap items-center gap-2">
              <CatalogExcelActionMenu
                canImport={canImport}
                onExport={exportServices}
                onTemplate={downloadServiceTemplate}
                onImport={() => setShowExcelImport(true)}
              />
              <button
                type="button"
                onClick={() => servicesQuery.refetch()}
                className="border-border bg-background-secondary text-foreground-muted hover:border-primary-500/60 inline-flex h-11 w-11 items-center justify-center rounded-xl border"
                title="Làm mới"
                aria-label="Làm mới danh sách dịch vụ"
              >
                <RefreshCw size={16} />
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="btn-primary inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold"
                >
                  <Plus size={16} /> Thêm dịch vụ
                </button>
              )}
            </div>
          }
        />

        <div className="border-border/70 bg-background-secondary overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-background text-foreground-muted text-xs uppercase">
              <tr>
                {orderedVisibleColumns.map((columnId) => (
                  <th key={columnId} className="whitespace-nowrap px-3 py-3">
                    {SERVICE_COLUMNS.find((column) => column.id === columnId)?.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border/60 divide-y">
              {servicesQuery.isLoading ? (
                <tr>
                  <td colSpan={orderedVisibleColumns.length} className="px-4 py-10 text-center">
                    <Loader2 className="mx-auto animate-spin" size={20} />
                  </td>
                </tr>
              ) : services.length === 0 ? (
                <tr>
                  <td
                    colSpan={orderedVisibleColumns.length}
                    className="text-foreground-muted px-4 py-10 text-center"
                  >
                    Chưa có dịch vụ
                  </td>
                </tr>
              ) : (
                services.map((service: any) => {
                  const duration = service.durationMinutes ?? service.duration
                  return (
                    <tr key={service.id} className="hover:bg-background/70">
                      {orderedVisibleColumns.map((columnId) => {
                        switch (columnId) {
                          case 'image':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                <ImageCell image={service.image} />
                              </td>
                            )
                          case 'code':
                            return (
                              <td key={columnId} className="px-3 py-2.5 font-mono text-xs">
                                {service.code || '—'}
                              </td>
                            )
                          case 'name':
                            return (
                              <td
                                key={columnId}
                                className="min-w-[260px] px-3 py-2.5 font-semibold"
                              >
                                <Link
                                  href={`/products/services/${service.id}`}
                                  className="hover:text-primary-500 block truncate transition-colors"
                                >
                                  {service.name}
                                </Link>
                              </td>
                            )
                          case 'price':
                            return (
                              <td key={columnId} className="whitespace-nowrap px-3 py-2.5">
                                {formatMoney(Number(service.price ?? service.basePrice ?? 0))}
                              </td>
                            )
                          case 'duration':
                            return (
                              <td key={columnId} className="whitespace-nowrap px-3 py-2.5">
                                {duration ? `${duration} phút` : '—'}
                              </td>
                            )
                          case 'unit':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                {service.unit || 'lần'}
                              </td>
                            )
                          case 'inventory':
                            return (
                              <td key={columnId} className="text-foreground-muted px-3 py-2.5">
                                Không áp dụng
                              </td>
                            )
                          case 'status':
                            return (
                              <td key={columnId} className="px-3 py-2.5">
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${service.isActive === false ? 'bg-foreground-muted/10 text-foreground-muted' : 'bg-emerald-500/10 text-emerald-600'}`}
                                >
                                  {service.isActive === false ? 'Lưu trữ' : 'Đang bán'}
                                </span>
                              </td>
                            )
                          case 'actions':
                            return (
                              <td key={columnId} className="px-3 py-2.5 text-right">
                                {canDelete && service.isActive !== false && (
                                  <button
                                    type="button"
                                    onClick={() => deleteMutation.mutate(service.id)}
                                    className="border-border text-foreground-muted inline-flex h-8 w-8 items-center justify-center rounded-lg border hover:text-red-600"
                                    title="Lưu trữ dịch vụ"
                                    aria-label="Lưu trữ dịch vụ"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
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
          <div className="border-border bg-background-secondary max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold">Thêm dịch vụ</h2>
                <p className="text-foreground-muted text-sm">Dịch vụ không trừ tồn kho khi bán.</p>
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
              <label className="text-sm md:col-span-2">
                Tên dịch vụ
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Mã dịch vụ
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Giá bán
                <input
                  type="number"
                  min="0"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Thời lượng (phút)
                <input
                  type="number"
                  min="0"
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Đơn vị
                <input
                  value={unit}
                  onChange={(event) => setUnit(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Giá vốn
                <input
                  type="number"
                  min="0"
                  value={costPrice}
                  onChange={(event) => setCostPrice(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                VAT (%)
                <input
                  type="number"
                  min="0"
                  value={vat}
                  onChange={(event) => setVat(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
                />
              </label>
              <label className="text-sm">
                Danh mục
                <select
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                  className="border-border bg-background mt-1 h-10 w-full rounded-lg border px-3"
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
              <div className="text-sm md:col-span-2">
                <span>Ảnh dịch vụ</span>
                <div className="border-border bg-background mt-1 flex items-center gap-3 rounded-lg border border-dashed p-3">
                  {image ? (
                    <Image
                      src={image}
                      alt="Ảnh dịch vụ"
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
                  <label className="border-border hover:border-primary-500/60 inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold">
                    <ImagePlus size={15} /> {imageUploading ? 'Đang tải...' : 'Chọn ảnh'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={imageUploading}
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (file) void uploadImage(file)
                      }}
                    />
                  </label>
                </div>
              </div>
              <label className="text-sm md:col-span-2">
                Mô tả
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className="border-border bg-background mt-1 min-h-20 w-full rounded-lg border px-3 py-2"
                />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="border-border h-10 rounded-lg border px-4 text-sm"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={
                  createMutation.isPending ||
                  imageUploading ||
                  !name.trim() ||
                  !price ||
                  Number(price) < 0
                }
                onClick={() => createMutation.mutate()}
                className="btn-primary inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm disabled:opacity-50"
              >
                {createMutation.isPending && <Loader2 className="animate-spin" size={15} />} Lưu
                dịch vụ
              </button>
            </div>
          </div>
        </div>
      )}

      <CatalogExcelImportModal<ServiceExcelRow[]>
        isOpen={showExcelImport}
        title="Nhập dịch vụ từ Excel"
        description="Dùng Mã chính để gom dòng dịch vụ gốc và các biến thể."
        helperText={[
          'Dòng gốc dùng Tính chất SP = SERVICE.',
          'Dòng biến thể dùng Tính chất SP = VARIANT.',
          'Mã dòng của biến thể phải là duy nhất trong hệ thống.',
        ]}
        onClose={() => setShowExcelImport(false)}
        parseFile={parseServiceExcel}
        requestPreview={requestServicePreview}
        commit={commitServiceImport}
        onSuccess={() => {
          void servicesQuery.refetch()
        }}
      />
    </PageContainer>
  )
}
