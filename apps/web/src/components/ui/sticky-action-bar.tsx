'use client';

import React from 'react';
import { CheckCircle2, Loader2, RotateCcw, Save } from 'lucide-react';
import { cn } from '@/lib/utils';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from './form-layout';

export interface StickyActionBarProps {
  /** Status message displayed on the left */
  statusText?: string;
  /** Highlights an amber dot when there are unsaved changes */
  isDirty?: boolean;
  /** Shows green saved feedback */
  isSaved?: boolean;
  /** Disables save while submitting */
  isSaving?: boolean;
  /** Optional read-only / disabled state */
  disabled?: boolean;
  /** Primary save button label */
  saveLabel?: string;
  /** Secondary reset/cancel button label */
  cancelLabel?: string;
  onSave?: () => void;
  onCancel?: () => void;
  /** Optional extra content on the right before primary action */
  extraActions?: React.ReactNode;
  className?: string;
}

export function StickyActionBar({
  statusText,
  isDirty = false,
  isSaved = false,
  isSaving = false,
  disabled = false,
  saveLabel = 'Lưu thay đổi',
  cancelLabel = 'Đặt lại',
  onSave,
  onCancel,
  extraActions,
  className,
}: StickyActionBarProps) {
  const defaultStatus = isSaved
    ? 'Đã lưu thay đổi'
    : isDirty
      ? 'Có thay đổi chưa lưu'
      : 'Đã đồng bộ với hệ thống';

  return (
    <div
      data-sticky-action-bar
      className={cn(
        'border-border bg-background-secondary/95 backdrop-blur-xs sticky bottom-0 z-20 -mx-3 mt-2 border-t px-3 py-2.5 shadow-[0_-2px_10px_rgba(15,23,42,0.04)] sm:-mx-5 sm:px-5',
        className,
      )}
    >
      <div className="mx-auto flex w-full max-w-[1520px] flex-wrap items-center justify-between gap-2.5">
        <div className="text-foreground-muted flex min-w-0 items-center gap-2 text-[12.5px]">
          <span
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              isSaved ? 'bg-emerald-500' : isDirty ? 'bg-amber-500' : 'bg-emerald-500/60',
            )}
          />
          <span className="text-foreground-secondary truncate font-medium">
            {statusText ?? defaultStatus}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {extraActions}
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              disabled={disabled || isSaving || !isDirty}
              className={uiButtonSecondaryClass}
            >
              <RotateCcw size={14} />
              <span className="hidden sm:inline">{cancelLabel}</span>
            </button>
          ) : null}
          {onSave ? (
            <button
              type="button"
              onClick={onSave}
              disabled={disabled || isSaving}
              className={uiButtonPrimaryClass}
            >
              {isSaving ? (
                <Loader2 size={15} className="animate-spin" />
              ) : isSaved ? (
                <CheckCircle2 size={15} />
              ) : (
                <Save size={15} />
              )}
              <span>{isSaving ? 'Đang lưu...' : isSaved ? 'Đã lưu' : saveLabel}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
