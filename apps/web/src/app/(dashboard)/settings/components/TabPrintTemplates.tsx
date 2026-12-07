import React, { useEffect, useMemo, useState } from 'react'
import { Printer, Save, CheckCircle2 } from 'lucide-react'
import { settingsApi, PrintTemplate } from '@/lib/api/settings.api'
import { sanitizePrintHtml } from '@/lib/sanitize-print-html'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

export function TabPrintTemplates() {
  const queryClient = useQueryClient()
  const [activeTemplate, setActiveTemplate] = useState<PrintTemplate | null>(null)

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['settings.print-templates'],
    queryFn: () => settingsApi.getPrintTemplates(),
  })

  useEffect(() => {
    if (!activeTemplate && templates.length > 0) {
      setActiveTemplate(templates[0])
    }
  }, [templates, activeTemplate])

  const mutation = useMutation({
    mutationFn: (data: { type: string; payload: { content: string; paperSize: string } }) =>
      settingsApi.updatePrintTemplate(data.type, data.payload),
    onSuccess: (updated) => {
      toast.success('Lưu mẫu in thành công')
      queryClient.setQueryData(['settings.print-templates'], (old: PrintTemplate[]) =>
        old.map((t) => (t.type === updated.type ? updated : t)),
      )
      setActiveTemplate(updated)
    },
    onError: () => {
      toast.error('Có lỗi xảy ra khi lưu mẫu in')
    },
  })

  const [content, setContent] = useState('')
  const [paperSize, setPaperSize] = useState('')

  const sanitizedPreviewHtml = useMemo(() => sanitizePrintHtml(content), [content])

  useEffect(() => {
    if (activeTemplate) {
      setContent(activeTemplate.content)
      setPaperSize(activeTemplate.paperSize)
    }
  }, [activeTemplate])

  const handleSave = () => {
    if (!activeTemplate) return
    mutation.mutate({
      type: activeTemplate.type,
      payload: { content, paperSize },
    })
  }

  if (isLoading) {
    return <div className="text-foreground-muted p-8 text-center">Đang tải...</div>
  }

  return (
    <div className="border-border/60 bg-background-secondary flex h-full min-h-[600px] flex-col overflow-hidden rounded-3xl border shadow-sm lg:flex-row">
      {/* Sidebar List */}
      <div className="border-border/50 bg-background-elevated w-full shrink-0 border-b lg:w-[280px] lg:border-b-0 lg:border-r">
        <div className="border-border/50 flex items-center gap-2 border-b p-4">
          <Printer size={18} className="text-primary-500" />
          <h3 className="text-foreground-base font-bold">Mẫu in</h3>
        </div>
        <div className="space-y-1 p-2">
          {templates.map((template) => (
            <button
              key={template.type}
              onClick={() => setActiveTemplate(template)}
              className={cn(
                'w-full rounded-xl px-3 py-2 text-left text-sm transition-all',
                activeTemplate?.type === template.type
                  ? 'bg-primary-500/10 text-primary-500 font-semibold'
                  : 'text-foreground-secondary hover:text-foreground-base hover:bg-black/5',
              )}
            >
              {template.name}
            </button>
          ))}
        </div>
      </div>

      {/* Editor */}
      <div className="bg-background-base flex min-h-0 flex-1 flex-col">
        {activeTemplate ? (
          <>
            <div className="border-border/50 flex shrink-0 items-center justify-between border-b p-4">
              <div>
                <h2 className="text-foreground-base text-lg font-bold">{activeTemplate.name}</h2>
                <p className="text-foreground-muted text-xs opacity-0">
                  Chỉnh sửa nội dung hóa đơn/phiếu in
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value)}
                  className="border-border/50 bg-background-elevated h-10 rounded-xl border px-3 text-sm font-medium outline-none"
                >
                  <option value="k80">Khổ K80 (80mm)</option>
                  <option value="a4">Khổ A4 (210mm)</option>
                  <option value="a5">Khổ A5 (148mm)</option>
                </select>

                <button
                  onClick={handleSave}
                  disabled={mutation.isPending}
                  className="bg-primary-500 flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:opacity-90 disabled:opacity-50"
                >
                  {mutation.isPending ? (
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                  ) : mutation.isSuccess ? (
                    <CheckCircle2 size={16} />
                  ) : (
                    <Save size={16} />
                  )}
                  Lưu
                </button>
              </div>
            </div>

            <div className="relative flex flex-1 gap-4 overflow-hidden p-4">
              <div className="relative flex flex-1 flex-col gap-2">
                <div className="text-foreground-base flex items-center justify-between text-sm font-semibold">
                  <span>Nội dung mẫu in (HTML)</span>
                  <span className="text-foreground-muted text-xs font-normal">
                    Sử dụng HTML và tailwind css
                  </span>
                </div>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="border-border/50 bg-background-elevated text-foreground-base focus:border-primary-500/50 h-full w-full resize-none rounded-xl border p-4 font-mono text-[13px] leading-relaxed outline-none"
                  spellCheck={false}
                />
                <div className="text-foreground-muted bg-primary-500/5 border-primary-500/10 shrink-0 rounded-lg border p-3 text-xs">
                  <strong>Biến có sẵn: </strong>
                  <code className="text-primary-500 mx-1">{'{{shopName}}'}</code>
                  <code className="text-primary-500 mx-1">{'{{shopAddress}}'}</code>
                  <code className="text-primary-500 mx-1">{'{{shopPhone}}'}</code>
                  <code className="text-primary-500 mx-1">{'{{totalAmount}}'}</code>
                  <code className="text-primary-500 mx-1">{'{{items_html}}'}</code>
                  v.v. Tùy thuộc vào phần in.
                </div>
              </div>

              <div className="relative flex flex-1 flex-col gap-2">
                <div className="text-foreground-base flex items-center justify-between text-sm font-semibold">
                  <span>Xem trước (Preview)</span>
                </div>
                <div className="border-border/50 flex-1 overflow-y-auto rounded-xl border bg-white p-4">
                  <div dangerouslySetInnerHTML={{ __html: sanitizedPreviewHtml }} />
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="text-foreground-muted flex h-full items-center justify-center text-sm">
            Chọn một mẫu in để chỉnh sửa
          </div>
        )}
      </div>
    </div>
  )
}
