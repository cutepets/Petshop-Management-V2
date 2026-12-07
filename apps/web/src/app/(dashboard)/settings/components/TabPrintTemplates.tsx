'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { settingsApi, PrintTemplate } from '@/lib/api/settings.api';
import { sanitizePrintHtml } from '@/lib/sanitize-print-html';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FormSection, uiSelectClass, uiTextareaClass } from '@/components/ui/form-layout';
import { StickyActionBar } from '@/components/ui/sticky-action-bar';

export function TabPrintTemplates() {
  const queryClient = useQueryClient();
  const [activeTemplate, setActiveTemplate] = useState<PrintTemplate | null>(null);

  const { data: templates = [], isLoading } = useQuery({
    queryKey: ['settings.print-templates'],
    queryFn: () => settingsApi.getPrintTemplates(),
  });

  useEffect(() => {
    if (!activeTemplate && templates.length > 0) {
      setActiveTemplate(templates[0]!);
    }
  }, [templates, activeTemplate]);

  const mutation = useMutation({
    mutationFn: (data: { type: string; payload: { content: string; paperSize: string } }) =>
      settingsApi.updatePrintTemplate(data.type, data.payload),
    onSuccess: (updated) => {
      toast.success('Lưu mẫu in thành công');
      queryClient.setQueryData(['settings.print-templates'], (old: PrintTemplate[] = []) =>
        old.map((t) => (t.type === updated.type ? updated : t)),
      );
      setActiveTemplate(updated);
    },
    onError: () => {
      toast.error('Có lỗi xảy ra khi lưu mẫu in');
    },
  });

  const [content, setContent] = useState('');
  const [paperSize, setPaperSize] = useState('');

  // Stored XSS protection: always sanitize HTML before preview rendering
  const sanitizedPreviewHtml = useMemo(() => sanitizePrintHtml(content), [content]);

  useEffect(() => {
    if (activeTemplate) {
      setContent(activeTemplate.content);
      setPaperSize(activeTemplate.paperSize);
    }
  }, [activeTemplate]);

  const isDirty = Boolean(
    activeTemplate &&
      (content !== activeTemplate.content || paperSize !== activeTemplate.paperSize),
  );

  const handleReset = () => {
    if (!activeTemplate) return;
    setContent(activeTemplate.content);
    setPaperSize(activeTemplate.paperSize);
  };

  const handleSave = () => {
    if (!activeTemplate) return;
    mutation.mutate({
      type: activeTemplate.type,
      payload: { content, paperSize },
    });
  };

  if (isLoading) {
    return (
      <div className="border-border bg-background-secondary text-foreground-muted flex h-48 items-center justify-center rounded-xl border text-sm">
        Đang tải mẫu in...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <FormSection
        title={activeTemplate ? activeTemplate.name : 'Quản lý mẫu in'}
        description="Tùy chỉnh nội dung HTML/CSS hóa đơn K80, A4, A5 kèm xem trước an toàn (đã lọc XSS)."
        icon={<Printer size={15} />}
        actions={
          activeTemplate ? (
            <select
              aria-label="Khổ giấy in"
              value={paperSize}
              onChange={(e) => setPaperSize(e.target.value)}
              className={cn(uiSelectClass, 'h-8 w-auto min-w-[155px] text-xs font-medium')}
            >
              <option value="k80">Khổ K80 (80mm)</option>
              <option value="a4">Khổ A4 (210mm)</option>
              <option value="a5">Khổ A5 (148mm)</option>
            </select>
          ) : null
        }
        noPadding
      >
        <div className="flex min-h-[540px] flex-col lg:flex-row">
          {/* Template Selector: horizontal scrollable strip on mobile/tablet, compact 220px column on desktop */}
          <div className="border-border bg-background-base/60 w-full shrink-0 border-b p-2 lg:w-[220px] lg:border-b-0 lg:border-r">
            <div className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col">
              {templates.map((template) => {
                const isSelected = activeTemplate?.type === template.type;
                return (
                  <button
                    key={template.type}
                    type="button"
                    onClick={() => setActiveTemplate(template)}
                    className={cn(
                      'shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-left text-[13px] transition-colors lg:w-full lg:whitespace-normal',
                      isSelected
                        ? 'bg-primary-500/12 text-primary-700 dark:text-primary-400 font-semibold'
                        : 'text-foreground-secondary hover:bg-background-tertiary hover:text-foreground-base font-medium',
                    )}
                  >
                    {template.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editor + Live Preview Split */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col p-4">
            {activeTemplate ? (
              <div className="grid min-h-[480px] flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="flex min-h-0 min-w-0 flex-col gap-2">
                  <div className="text-foreground-secondary flex items-center justify-between text-xs font-semibold">
                    <span>Nội dung mẫu in (HTML)</span>
                    <span className="text-foreground-muted font-normal">
                      Hỗ trợ HTML & Tailwind CSS
                    </span>
                  </div>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className={cn(
                      uiTextareaClass,
                      'min-h-[340px] flex-1 resize-none font-mono text-[12.5px] leading-relaxed',
                    )}
                    spellCheck={false}
                  />
                  <div className="border-primary-500/20 bg-primary-500/5 text-foreground-muted rounded-lg border px-3 py-2 text-xs">
                    <strong className="text-foreground-base">Biến có sẵn: </strong>
                    <code className="text-primary-600 dark:text-primary-400 mx-1">
                      {'{{shopName}}'}
                    </code>
                    <code className="text-primary-600 dark:text-primary-400 mx-1">
                      {'{{shopAddress}}'}
                    </code>
                    <code className="text-primary-600 dark:text-primary-400 mx-1">
                      {'{{shopPhone}}'}
                    </code>
                    <code className="text-primary-600 dark:text-primary-400 mx-1">
                      {'{{totalAmount}}'}
                    </code>
                    <code className="text-primary-600 dark:text-primary-400 mx-1">
                      {'{{items_html}}'}
                    </code>
                  </div>
                </div>

                <div className="flex min-h-0 min-w-0 flex-col gap-2">
                  <div className="text-foreground-secondary flex items-center justify-between text-xs font-semibold">
                    <span>Xem trước (Preview)</span>
                    <span className="text-foreground-muted font-normal">
                      Khổ: {paperSize.toUpperCase()}
                    </span>
                  </div>
                  <div className="border-input-border min-h-[340px] flex-1 overflow-y-auto rounded-lg border bg-white p-4 text-slate-900">
                    <div dangerouslySetInnerHTML={{ __html: sanitizedPreviewHtml }} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-foreground-muted flex h-full items-center justify-center text-sm">
                Chọn một mẫu in để chỉnh sửa
              </div>
            )}
          </div>
        </div>
      </FormSection>

      {activeTemplate ? (
        <StickyActionBar
          isDirty={isDirty}
          isSaved={mutation.isSuccess && !isDirty}
          isSaving={mutation.isPending}
          statusText={
            isDirty
              ? `Có thay đổi chưa lưu ở mẫu "${activeTemplate.name}"`
              : `Đang chỉnh sửa mẫu "${activeTemplate.name}"`
          }
          onCancel={handleReset}
          onSave={handleSave}
          saveLabel="Lưu mẫu in"
        />
      ) : null}
    </div>
  );
}
