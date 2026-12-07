import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Plan A Standard Form Control Classes
 * White surface in light mode, crisp slate-300 border, brand emerald focus ring,
 * visually distinct disabled/readonly state (no dark bg-black/20).
 */
export const uiInputClass =
  'w-full h-9 rounded-lg border border-input-border bg-input px-3 text-[13.5px] text-foreground-base placeholder:text-foreground-muted/75 outline-none transition-colors hover:border-foreground-muted/50 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:bg-input-disabled disabled:text-foreground-muted read-only:bg-input-disabled read-only:text-foreground-secondary';

export const uiSelectClass =
  'w-full h-9 rounded-lg border border-input-border bg-input px-3 text-[13.5px] text-foreground-base outline-none transition-colors hover:border-foreground-muted/50 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:bg-input-disabled disabled:text-foreground-muted cursor-pointer';

export const uiTextareaClass =
  'w-full rounded-lg border border-input-border bg-input px-3 py-2 text-[13.5px] text-foreground-base placeholder:text-foreground-muted/75 outline-none transition-colors hover:border-foreground-muted/50 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:bg-input-disabled disabled:text-foreground-muted read-only:bg-input-disabled read-only:text-foreground-secondary';

export const uiButtonPrimaryClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 disabled:cursor-not-allowed disabled:opacity-55';

export const uiButtonSecondaryClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-input-border bg-background-secondary px-3.5 text-[13px] font-medium text-foreground-base shadow-xs transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 disabled:cursor-not-allowed disabled:opacity-55';

export const uiButtonDangerClass =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/35 disabled:cursor-not-allowed disabled:opacity-55';

export const uiButtonGhostClass =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-foreground-secondary transition-colors hover:bg-background-tertiary hover:text-foreground-base disabled:cursor-not-allowed disabled:opacity-55';

/**
 * Locks form workspace width to 1520px centered on 1920px / 2560px displays
 * while staying fluid with tight padding on mobile/tablet/laptop.
 */
export function FormWorkspace({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full min-w-0 max-w-[1520px] flex-col gap-3.5 px-3 py-3 sm:px-5 sm:py-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface FormSectionProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  noPadding?: boolean;
}

export function FormSection({
  title,
  description,
  icon,
  actions,
  children,
  className,
  bodyClassName,
  noPadding = false,
}: FormSectionProps) {
  return (
    <section
      className={cn(
        'border-border bg-background-secondary min-w-0 rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
        className,
      )}
    >
      {title || actions ? (
        <div className="border-border flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? (
              <div className="bg-primary-500/10 text-primary-600 dark:text-primary-400 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
                {icon}
              </div>
            ) : null}
            <div className="min-w-0">
              {title ? (
                <h2 className="text-foreground-base truncate text-[14px] font-semibold leading-tight">
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p className="text-foreground-muted mt-0.5 text-[12px] leading-snug">
                  {description}
                </p>
              ) : null}
            </div>
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      <div className={cn(!noPadding && 'p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

const GRID_COLS_MAP = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
  12: 'grid-cols-1 lg:grid-cols-12',
} as const;

export function FormGrid({
  cols = 2,
  className,
  children,
}: {
  cols?: keyof typeof GRID_COLS_MAP;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('grid min-w-0 gap-3', GRID_COLS_MAP[cols], className)}>{children}</div>;
}

export function FormField({
  label,
  htmlFor,
  required,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="text-foreground-secondary block text-[12.5px] font-semibold leading-none"
      >
        {label}
        {required ? <span className="ml-0.5 text-red-500">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-[11.5px] font-medium text-red-500">{error}</p>
      ) : hint ? (
        <p className="text-foreground-muted text-[11.5px] leading-snug">{hint}</p>
      ) : null}
    </div>
  );
}
