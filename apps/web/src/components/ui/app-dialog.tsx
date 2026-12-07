'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const MAX_WIDTH_MAP = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
} as const;

export interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  eyebrow?: string;
  icon?: React.ReactNode;
  maxWidth?: keyof typeof MAX_WIDTH_MAP;
  footer?: React.ReactNode;
  children: React.ReactNode;
  contentClassName?: string;
}

export function AppDialog({
  open,
  onOpenChange,
  title,
  description,
  eyebrow,
  icon,
  maxWidth = 'md',
  footer,
  children,
  contentClassName,
}: AppDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="app-modal-overlay data-[state=open]:animate-fade-in fixed inset-0 z-50" />
        <Dialog.Content
          className={cn(
            'border-border bg-background-secondary fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none',
            MAX_WIDTH_MAP[maxWidth],
            contentClassName,
          )}
        >
          <div className="border-border flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4">
            <div className="flex min-w-0 items-start gap-3">
              {icon ? <div className="shrink-0">{icon}</div> : null}
              <div className="min-w-0">
                {eyebrow ? (
                  <p className="text-primary-600 dark:text-primary-400 mb-0.5 text-[11px] font-bold uppercase tracking-wider">
                    {eyebrow}
                  </p>
                ) : null}
                <Dialog.Title className="text-foreground-base text-[15px] font-bold leading-snug">
                  {title}
                </Dialog.Title>
                {description ? (
                  <Dialog.Description className="text-foreground-muted mt-0.5 text-[12.5px] leading-snug">
                    {description}
                  </Dialog.Description>
                ) : null}
              </div>
            </div>
            <Dialog.Close
              aria-label="Đóng"
              className="text-foreground-muted hover:bg-background-tertiary hover:text-foreground-base rounded-lg p-1.5 transition-colors"
            >
              <X size={17} />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

          {footer ? (
            <div className="border-border bg-background-base/60 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
