'use client'

import { useMemo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertCircle, FileSpreadsheet, Loader2, UploadCloud, X } from 'lucide-react'
import {
  inventoryApi,
  type ProductImportMode,
  type ProductImportPreviewResult,
  type ProductImportRequest,
} from '@/lib/api/inventory.api'
import { parseProductExcel, type ParsedProductExcelFile } from './product-excel'
import { toast } from 'sonner'

interface ProductExcelModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

const MODE_OPTIONS: Array<{ value: ProductImportMode; label: string; description: string }> = [
  {
    value: 'update',
    label: 'Cập nhật theo SKU',
    description: 'So khớp theo SKU để cập nhật dữ liệu hiện có. Ô trống sẽ được bỏ qua.',
  },
  {
    value: 'create',
    label: 'Thêm mới',
    description: 'Tạo mới theo Mã chính và SKU dòng. SKU đã tồn tại sẽ bị báo lỗi và bỏ qua.',
  },
]

export function ProductExcelModal({ isOpen, onClose, onSuccess }: ProductExcelModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<ProductImportMode>('update')
  const [isDragOver, setIsDragOver] = useState(false)
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsedFile, setParsedFile] = useState<ParsedProductExcelFile | null>(null)
  const [preview, setPreview] = useState<ProductImportPreviewResult | null>(null)

  const previewMutation = useMutation({
    mutationFn: async (payload: ProductImportRequest) => inventoryApi.previewProductImport(payload),
    onSuccess: (result) => {
      setPreview(result?.data ?? null)
    },
    onError: (error: any) => {
      setPreview(null)
      toast.error(error?.response?.data?.message || 'Không thể preview file Excel.')
    },
  })

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!parsedFile) throw new Error('Chua co dữ liệu de nhap.')
      return inventoryApi.commitProductImport({
        mode,
        rows: parsedFile.rows,
        includedColumns: parsedFile.includedColumns,
        priceBookHeaders: parsedFile.priceBookHeaders,
      })
    },
    onSuccess: (result) => {
      toast.success(result?.message || 'Đã nhập Excel sản phẩm thành công.')
      resetState()
      onSuccess()
      onClose()
    },
    onError: (error: any) => {
      toast.error(
        error?.response?.data?.message || error?.message || 'Không thể nhập Excel sản phẩm.',
      )
    },
  })

  const previewItems = useMemo(() => preview?.items.slice(0, 12) ?? [], [preview])

  if (!isOpen) return null

  const resetState = () => {
    setFileName(null)
    setParsedFile(null)
    setPreview(null)
    setIsDragOver(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const requestPreview = async (nextMode: ProductImportMode, nextFile: ParsedProductExcelFile) => {
    await previewMutation.mutateAsync({
      mode: nextMode,
      rows: nextFile.rows,
      includedColumns: nextFile.includedColumns,
      priceBookHeaders: nextFile.priceBookHeaders,
    })
  }

  const processFile = async (file: File) => {
    setFileName(file.name)
    const nextFile = await parseProductExcel(file)
    if (nextFile.rows.length === 0) {
      setParsedFile(null)
      setPreview(null)
      throw new Error('File Excel không có dữ liệu hợp lệ.')
    }

    setParsedFile(nextFile)
    await requestPreview(mode, nextFile)
  }

  const handleFileSelect = async (file?: File | null) => {
    if (!file) return
    try {
      await processFile(file)
    } catch (error: any) {
      toast.error(error?.message || 'Không thể đọc file Excel.')
    }
  }

  return (
    <div className="app-modal-overlay fixed inset-0 z-[120] flex items-center justify-center px-4 py-6">
      <div className="border-border bg-background flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border shadow-2xl">
        <div className="border-border flex items-start justify-between gap-4 border-b px-6 py-5">
          <div>
            <div className="text-foreground flex items-center gap-2 text-lg font-bold">
              <FileSpreadsheet size={18} className="text-primary-500" />
              Nhập sản phẩm từ Excel
            </div>
            <p className="text-foreground-muted mt-1 text-sm">
              Import nhan dien theo ten cot. Co the giu lai cot bat buoc va cot cần cập nhật de file
              gon hon.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetState()
              onClose()
            }}
            className="text-foreground-muted hover:bg-background-secondary hover:text-foreground inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-6 overflow-hidden px-6 py-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="border-border bg-background-secondary/20 rounded-2xl border p-4">
              <div className="text-foreground-muted text-xs font-bold uppercase tracking-[0.18em]">
                Bước 1
              </div>
              <div className="mt-3 space-y-3">
                {MODE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={async () => {
                      setMode(option.value)
                      if (parsedFile) {
                        await requestPreview(option.value, parsedFile)
                      }
                    }}
                    className={`w-full rounded-2xl border px-4 py-3 text-left transition-colors ${
                      mode === option.value
                        ? 'border-primary-500 bg-primary-500/10'
                        : 'border-border bg-background hover:border-primary-500/40'
                    }`}
                  >
                    <div className="text-foreground font-semibold">{option.label}</div>
                    <div className="text-foreground-muted mt-1 text-xs leading-5">
                      {option.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-border bg-background-secondary/20 rounded-2xl border p-4">
              <div className="text-foreground-muted text-xs font-bold uppercase tracking-[0.18em]">
                Bước 2
              </div>
              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setIsDragOver(true)
                }}
                onDragLeave={(event) => {
                  event.preventDefault()
                  setIsDragOver(false)
                }}
                onDrop={async (event) => {
                  event.preventDefault()
                  setIsDragOver(false)
                  await handleFileSelect(event.dataTransfer.files?.[0])
                }}
                className={`mt-3 rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                  isDragOver
                    ? 'border-primary-500 bg-primary-500/5'
                    : 'border-border bg-background hover:border-primary-500/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={async (event) => {
                    await handleFileSelect(event.target.files?.[0])
                  }}
                />
                <div className="border-border bg-background-secondary text-foreground-muted mx-auto flex h-14 w-14 items-center justify-center rounded-full border">
                  <UploadCloud size={24} />
                </div>
                <div className="text-foreground mt-4 text-sm font-semibold">
                  Bam chon file hoac keo tha vao day
                </div>
                <div className="text-foreground-muted mt-1 text-xs">
                  Chi hỗ trợ dinh dang `.xlsx`
                </div>
                {fileName ? (
                  <div className="border-border bg-background text-foreground mt-4 rounded-xl border px-3 py-2 text-xs">
                    File hiện tại: <span className="font-semibold">{fileName}</span>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-primary-500 mt-4 inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                >
                  Chon file Excel
                </button>
              </div>
            </div>

            <div className="border-primary-500/20 bg-primary-500/5 text-foreground rounded-2xl border p-4 text-sm">
              <div className="flex items-start gap-3">
                <AlertCircle size={18} className="text-primary-500 mt-0.5 shrink-0" />
                <div className="text-foreground-muted space-y-1 text-xs leading-5">
                  <p>
                    Mỗi dòng là 1 SKU vận hành. Hệ thống tự nhận diện dòng quy đổi từ SKU nguồn quy
                    đổi và Tỷ lệ quy đổi.
                  </p>
                  <p>
                    Hai cột quy đổi phải đi cùng nhau; để trống cả hai là dòng sản phẩm/biến thể
                    bình thường.
                  </p>
                  <p>Cot gia dong được nhan dien theo ten bang gia hien co trong cai dat.</p>
                  <p>
                    Trong mode update, có thể xóa bớt cột không cần cập nhật nhưng phải giữ Mã chính
                    và SKU.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-border bg-background-secondary/10 min-h-0 overflow-hidden rounded-2xl border">
            <div className="border-border border-b px-5 py-4">
              <div className="text-foreground-muted text-xs font-bold uppercase tracking-[0.18em]">
                Bước 3
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                <div className="bg-background text-foreground rounded-xl px-3 py-2">
                  Tổng dòng:{' '}
                  <span className="font-semibold">
                    {preview?.summary.totalRows ?? parsedFile?.rows.length ?? 0}
                  </span>
                </div>
                <div className="bg-background text-foreground rounded-xl px-3 py-2">
                  Hợp lệ:{' '}
                  <span className="font-semibold text-emerald-500">
                    {preview?.summary.validRows ?? 0}
                  </span>
                </div>
                <div className="bg-background text-foreground rounded-xl px-3 py-2">
                  Bỏ qua:{' '}
                  <span className="font-semibold text-amber-500">
                    {preview?.summary.skippedRows ?? 0}
                  </span>
                </div>
                <div className="bg-background text-foreground rounded-xl px-3 py-2">
                  Lỗi:{' '}
                  <span className="font-semibold text-red-500">
                    {preview?.summary.errorCount ?? 0}
                  </span>
                </div>
              </div>
            </div>

            <div className="min-h-0 overflow-auto px-5 py-4">
              {previewMutation.isPending ? (
                <div className="text-foreground-muted flex h-full min-h-[260px] items-center justify-center">
                  <Loader2 size={20} className="mr-2 animate-spin" />
                  Dang phan tich file Excel...
                </div>
              ) : preview ? (
                <div className="space-y-4">
                  {preview.groups.some((group) => !group.valid) ? (
                    <div className="rounded-2xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-500">
                      Có nhóm dữ liệu không hợp lệ. Các nhóm này sẽ bị bỏ qua khi xác nhận.
                    </div>
                  ) : null}

                  <div className="border-border overflow-hidden rounded-2xl border">
                    <table className="min-w-full text-sm">
                      <thead className="bg-background">
                        <tr className="text-foreground-muted text-left text-xs uppercase tracking-[0.16em]">
                          <th className="px-4 py-3">Dong</th>
                          <th className="px-4 py-3">Mã chính</th>
                          <th className="px-4 py-3">SKU</th>
                          <th className="px-4 py-3">Ket qua</th>
                          <th className="px-4 py-3">Chi tiet</th>
                        </tr>
                      </thead>
                      <tbody className="divide-border divide-y">
                        {previewItems.map((item) => (
                          <tr key={`${item.rowNumber}-${item.sku}`} className="align-top">
                            <td className="text-foreground-muted px-4 py-3">{item.rowNumber}</td>
                            <td className="text-foreground px-4 py-3 font-medium">
                              {item.groupCode}
                            </td>
                            <td className="text-foreground px-4 py-3 font-mono text-xs">
                              {item.sku}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  item.action === 'create' || item.action === 'update'
                                    ? 'bg-emerald-500/10 text-emerald-500'
                                    : 'bg-amber-500/10 text-amber-500'
                                }`}
                              >
                                {item.action === 'create'
                                  ? 'Tạo mới'
                                  : item.action === 'update'
                                    ? 'Cập nhật'
                                    : 'Bỏ qua'}
                              </span>
                            </td>
                            <td className="text-foreground-muted px-4 py-3 text-xs leading-5">
                              {item.messages.length > 0 ? item.messages.join(' ') : 'Hợp lệ.'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {preview.items.length > previewItems.length ? (
                    <div className="text-foreground-muted text-xs">
                      Dang hien thi {previewItems.length}/{preview.items.length} dong preview dau
                      tien.
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="text-foreground-muted flex h-full min-h-[260px] items-center justify-center text-center text-sm">
                  Chua co preview. Hay chon file Excel de hệ thống phan tich truoc khi nhap.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-border bg-background flex items-center justify-between gap-3 border-t px-6 py-4">
          <button
            type="button"
            onClick={resetState}
            className="border-border text-foreground hover:bg-background-secondary inline-flex h-10 items-center justify-center rounded-xl border px-4 text-sm font-medium transition-colors"
          >
            Xóa file hiện tại
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                resetState()
                onClose()
              }}
              className="border-border text-foreground hover:bg-background-secondary inline-flex h-10 items-center justify-center rounded-xl border px-4 text-sm font-medium transition-colors"
            >
              Huy
            </button>
            <button
              type="button"
              onClick={() => commitMutation.mutate()}
              disabled={
                !preview?.canCommit || commitMutation.isPending || previewMutation.isPending
              }
              className="bg-primary-500 inline-flex h-10 items-center justify-center rounded-xl px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {commitMutation.isPending ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                'Xác nhận nhap'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
