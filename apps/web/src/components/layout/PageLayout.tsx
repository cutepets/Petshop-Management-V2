import React, { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { LucideIcon } from 'lucide-react';

// Page Container - The root wrapper for a page, keeping consistent max-width and padding
interface PageContainerProps {
  children: ReactNode;
  className?: string;
  maxWidth?: 'lg' | 'xl' | '2xl' | 'full';
  variant?: 'default' | 'data-list';
}

const maxWidthMap = {
  lg: 'w-full max-w-[1024px]',
  xl: 'w-full max-w-[1280px]',
  '2xl': 'w-full max-w-[1400px]',
  full: 'w-full',
};

export function PageContainer({
  children,
  className,
  maxWidth = 'full',
  variant = 'default',
}: PageContainerProps) {
  return (
    <div
      data-datalist-page={variant === 'data-list' ? '' : undefined}
      className={cn(
        'flex min-h-full w-full min-w-0 flex-col gap-4',
        maxWidthMap[maxWidth],
        variant === 'data-list' && 'h-full min-h-0 gap-0 overflow-hidden py-0',
        className,
      )}
    >
      {children}
    </div>
  );
}

// Page Header
interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-2 flex flex-col justify-between gap-4 md:flex-row md:items-center',
        className,
      )}
    >
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="text-primary-500 bg-primary-500/10 border-primary-500/20 shrink-0 rounded-xl border p-2.5">
            <Icon size={26} />
          </div>
        )}
        <div>
          <h1 className="text-foreground-base text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="text-foreground-secondary mt-0.5 text-sm">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
    </div>
  );
}

// Page Content Block - Usually what wraps cards or forms (like the transparent subtle backgrounds)
interface PageContentProps {
  children: ReactNode;
  className?: string;
}

export function PageContent({ children, className }: PageContentProps) {
  return (
    <div
      className={cn(
        'bg-background-secondary border-border/50 relative overflow-hidden rounded-3xl border p-6 shadow-sm lg:p-8',
        className,
      )}
    >
      {children}
    </div>
  );
}
