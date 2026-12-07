'use client';

import {
  ArrowLeft,
  ArrowLeftRight,
  CopyPlus,
  CreditCard,
  Loader2,
  Package,
  Save,
  XCircle,
} from 'lucide-react';
import { OrderStatusBadge } from './order-badges';
import type { OrderWorkspaceMode } from './order.types';
import { OrderCustomerSection } from './OrderCustomerSection';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';

type StepState = 'pending' | 'active' | 'done' | 'alert';

interface ProgressStep {
  key: string;
  label: string;
  state: StepState;
  meta?: string;
}

interface OrderTopBarProps {
  mode: OrderWorkspaceMode;
  order?: any;
  draft: any;
  customerSearch: string;
  customerResults: any[];
  selectedCustomerName: string;
  selectedCustomerPhone?: string;
  selectedCustomerAddress?: string;
  customerPoints?: number;
  customerDebt?: number;
  branchName: string;
  showBranch?: boolean;
  operatorName: string;
  operatorCode?: string;
  isEditing: boolean;
  pendingAction: boolean;
  canEdit: boolean;
  visibleProgressSteps: ProgressStep[];
  actionFlags: any;
  onBack: () => void;
  onEdit: () => void;
  onSave: () => void;
  onCancelEdit: () => void;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: any) => void;
  onClearCustomer: () => void;
  customerId?: string;
  customerName?: string;
  cartItems?: any[];
  onRemoveCustomer: () => void;
  onSelectSuggestedService?: (service: any, petId: string, petName?: string) => void;
  onOpenPay: () => void;
  onOpenExportStock: () => void;
  onOpenRefund: () => void;
  onOpenReturn: () => void;
  onCancelOrder: () => void;
  onDuplicateOrder: () => void;
  onOpenPos: () => void;
}

export function OrderTopBar({
  mode,
  order,
  branchName,
  showBranch,
  operatorName,
  isEditing,
  pendingAction,
  visibleProgressSteps,
  actionFlags,
  onBack,
  onSave,
  onSelectCustomer,
  onOpenPay,
  customerId,
  customerName,
  cartItems,
  onRemoveCustomer,
  onSelectSuggestedService,
  onOpenExportStock,
  onOpenReturn,
  onCancelOrder,
  onDuplicateOrder,
}: OrderTopBarProps) {
  const showDetailActionGrid = mode === 'detail' && !isEditing;

  return (
    <div className="border-border bg-background-secondary relative z-30 shrink-0 border-b">
      <div className="divide-border flex flex-col divide-y lg:flex-row lg:items-stretch lg:divide-x lg:divide-y-0">
        {/* Col 1+2: Customer + Pet */}
        <OrderCustomerSection
          customerId={customerId}
          customerName={customerName}
          cartItems={cartItems}
          isEditing={isEditing}
          onSelectCustomer={(id, name) => onSelectCustomer({ id, fullName: name })}
          onRemoveCustomer={onRemoveCustomer}
          onSelectSuggestedService={onSelectSuggestedService}
          col1HeaderNode={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="border-border bg-background-base text-foreground-muted hover:border-primary-500/40 hover:text-primary-600 focus-visible:ring-primary-500 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors focus-visible:ring-2"
                title="Quay lại danh sách"
              >
                <ArrowLeft size={12} />
              </button>
              <span className="text-foreground-secondary truncate font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                {mode === 'create' ? 'Tạo đơn hàng mới' : order?.orderNumber || 'Chi tiết đơn'}
              </span>
            </div>
          }
        />

        {/* Col 3: Chi nhánh + Nhân viên */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 px-3.5 py-2.5 lg:flex-col lg:items-start lg:justify-center lg:gap-1.5 lg:px-4 lg:py-3">
          {showBranch !== false ? (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
                Chi nhánh:
              </span>
              <span className="text-foreground-base text-[13px] font-semibold">
                {branchName || '—'}
              </span>
            </div>
          ) : null}
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="text-foreground-muted text-[10.5px] font-semibold uppercase tracking-wider">
              Nhân viên:
            </span>
            <span className="text-foreground-base text-[13px] font-semibold">
              {operatorName || '—'}
            </span>
          </div>
          {mode === 'detail' ? (
            <div>
              <OrderStatusBadge status={order?.status} />
            </div>
          ) : null}
        </div>

        {/* Col 4: Progress Stepper */}
        <div className="flex min-w-0 flex-1 items-center px-3 py-2.5 lg:min-w-[210px] lg:px-5 lg:py-3">
          <div className="flex w-full items-start justify-between gap-1">
            {visibleProgressSteps.map((step, index) => (
              <div
                key={`${step.key}-${index}`}
                className="relative flex min-w-0 flex-1 flex-col items-center justify-start gap-1 py-0.5 text-center"
              >
                <div className="relative flex w-full justify-center px-1">
                  <div
                    className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                      step.state === 'alert'
                        ? 'bg-rose-500/12 border-rose-500/50 text-rose-600 dark:text-rose-400'
                        : step.state === 'done' || step.state === 'active'
                          ? 'border-primary-500/50 bg-primary-500/12 text-primary-700 dark:text-primary-400'
                          : 'border-border bg-background-base text-foreground-muted'
                    }`}
                  >
                    {index + 1}
                  </div>
                  {index < visibleProgressSteps.length - 1 ? (
                    <div
                      className={`absolute top-1/2 h-px -translate-y-1/2 ${
                        visibleProgressSteps[index + 1]?.state === 'alert'
                          ? 'bg-rose-500/40'
                          : step.state === 'done'
                            ? 'bg-primary-500/50'
                            : 'bg-border'
                      }`}
                      style={{ left: 'calc(50% + 15px)', right: 'calc(-50% + 15px)' }}
                    />
                  ) : null}
                </div>
                <div className="min-w-0 max-w-full">
                  <div
                    className={`truncate text-[11px] font-semibold leading-tight ${
                      step.state === 'alert'
                        ? 'text-rose-600 dark:text-rose-400'
                        : step.state === 'active'
                          ? 'text-primary-700 dark:text-primary-400'
                          : step.state === 'done'
                            ? 'text-foreground-base'
                            : 'text-foreground-muted'
                    }`}
                  >
                    {step.label}
                  </div>
                  <div className="text-foreground-muted mt-0.5 truncate text-[10px]">
                    {step.meta || '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Col 5: Action Controls */}
        <div className="flex shrink-0 flex-col items-stretch justify-center gap-2 px-3.5 py-2.5 lg:items-end lg:px-4 lg:py-3">
          {mode === 'create' ? (
            <button
              type="button"
              onClick={onSave}
              disabled={pendingAction}
              className={`${uiButtonPrimaryClass} h-9 px-4`}
            >
              {pendingAction ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Tạo đơn hàng
            </button>
          ) : null}

          {mode === 'detail' ? (
            <div
              className={
                showDetailActionGrid
                  ? 'grid w-full grid-cols-2 gap-1.5 sm:flex sm:flex-wrap lg:grid lg:w-auto lg:min-w-[232px] lg:grid-cols-2'
                  : 'flex flex-wrap justify-end gap-1.5'
              }
            >
              {actionFlags.canPayCurrentOrder ? (
                <button
                  type="button"
                  onClick={onOpenPay}
                  className={`${uiButtonPrimaryClass} order-1 h-8 px-3 text-[12.5px]`}
                >
                  <CreditCard size={13} />
                  Thu tiền
                </button>
              ) : null}

              {actionFlags.canExportCurrentOrder ? (
                <button
                  type="button"
                  onClick={onOpenExportStock}
                  className="shadow-xs order-2 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-sky-700"
                >
                  <Package size={13} />
                  Xuất kho
                </button>
              ) : null}

              {order?.id ? (
                <button
                  type="button"
                  onClick={onDuplicateOrder}
                  className={`${uiButtonSecondaryClass} order-3 h-8 px-3 text-[12.5px]`}
                  title="Sao chép thành đơn mới"
                >
                  <CopyPlus size={13} />
                  Sao chép
                </button>
              ) : null}

              {actionFlags.canReturnCurrentOrder ? (
                <button
                  type="button"
                  onClick={onOpenReturn}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 text-[12.5px] font-semibold text-amber-700 transition-colors hover:bg-amber-500/15 dark:text-amber-400"
                >
                  <ArrowLeftRight size={13} />
                  Đổi/trả
                </button>
              ) : null}

              {actionFlags.canCancelOrder ? (
                <button
                  type="button"
                  onClick={onCancelOrder}
                  disabled={pendingAction}
                  className="order-4 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-[12.5px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-60 dark:text-rose-400"
                >
                  <XCircle size={13} />
                  Hủy đơn
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
