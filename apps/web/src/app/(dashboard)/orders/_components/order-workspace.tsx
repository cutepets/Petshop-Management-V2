'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  PencilLine,
  Printer,
  Save,
  XCircle,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

import { OrderTopBar } from './order/order-top-bar';
import { OrderRightPanel } from './order/order-right-panel';
import type { OrderWorkspaceMode } from './order/order.types';
import { useOrderWorkspace } from './order/use-order-workspace';
import {
  buildOrderQrIntentStorageKey,
  createOrderQrPaymentIntent,
} from '@/app/(dashboard)/_shared/payment/payment-intent.utils';
import { usePaymentIntentSession } from '@/app/(dashboard)/_shared/payment/use-payment-intent-session';
import { OrderProductSearch } from './order/OrderProductSearch';
import { OrderCartSection } from './order/OrderCartSection';
import { useBranches } from '@/app/(dashboard)/_shared/branches/use-branches';
import { OrderQrResumeBanner, OrderTempItemBanner } from './order/order-workspace-banners';
import { confirmDialog } from '@/components/ui/confirmation-provider';
import { StickyActionBar } from '@/components/ui/sticky-action-bar';
import { uiButtonPrimaryClass, uiButtonSecondaryClass } from '@/components/ui/form-layout';

// ── Lazy-loaded Modals (zero bundle impact until opened) ─────────────────────

const ServiceBookingModal = dynamic(
  () =>
    import('@/app/(dashboard)/_shared/service/components/ServiceBookingModal').then(
      (mod) => mod.ServiceBookingModal,
    ),
  { ssr: false },
);

const ExportStockModal = dynamic(
  () => import('./export-stock-modal').then((mod) => mod.ExportStockModal),
  { ssr: false },
);

const OrderPaymentModal = dynamic(
  () =>
    import('@/app/(dashboard)/_shared/payment/components/PaymentModal').then(
      (mod) => mod.PaymentModal,
    ),
  { ssr: false },
);

const OrderPetPickerModal = dynamic(
  () => import('./order-pet-picker-modal').then((mod) => mod.OrderPetPickerModal),
  { ssr: false },
);

const OrderRefundModal = dynamic(
  () => import('./order-refund-modal').then((mod) => mod.OrderRefundModal),
  { ssr: false },
);

const OrderReturnModal = dynamic(
  () => import('./order-return-modal').then((mod) => mod.OrderReturnModal),
  { ssr: false },
);

const HotelServiceConfirmModal = dynamic(
  () =>
    import('@/app/(dashboard)/pos/components/HotelServiceConfirmModal').then(
      (mod) => mod.HotelServiceConfirmModal,
    ),
  { ssr: false },
);

const QrPaymentModal = dynamic(
  () =>
    import('@/app/(dashboard)/_shared/payment/components/QrPaymentModal').then(
      (mod) => mod.QrPaymentModal,
    ),
  { ssr: false },
);

const SwapTempItemModal = dynamic(
  () => import('./swap-temp-item-modal').then((mod) => mod.SwapTempItemModal),
  { ssr: false },
);

const SwapGroomingServiceModal = dynamic(
  () => import('./swap-grooming-service-modal').then((mod) => mod.SwapGroomingServiceModal),
  { ssr: false },
);

export function OrderWorkspace({
  mode,
  orderId,
  copyFromOrderId,
}: {
  mode: OrderWorkspaceMode;
  orderId?: string;
  copyFromOrderId?: string;
}) {
  const { data: branches = [] } = useBranches();
  const workspace = useOrderWorkspace({ mode, orderId, copyFromOrderId });
  const showPrintActions = mode === 'detail' && Boolean(workspace.printPayload);

  const [swapItemTarget, setSwapItemTarget] = useState<{
    id: string;
    description: string;
    unitPrice: number;
  } | null>(null);
  const [swapGroomingTarget, setSwapGroomingTarget] = useState<{
    id: string;
    description: string;
    unitPrice: number;
    quantity: number;
    discountItem: number;
    petId?: string;
    petName?: string;
    pricingRuleId?: string;
    packageCode?: string;
    sessionId?: string | null;
  } | null>(null);
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  const [discountEditingId, setDiscountEditingId] = useState<string | null>(null);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [showOrderDiscountEditor, setShowOrderDiscountEditor] = useState(false);

  const tempItemCount =
    workspace.order?.stockExportedAt && Array.isArray(workspace.order?.items)
      ? workspace.order.items.filter((item: any) => item.isTemp).length
      : 0;

  const orderNumber = workspace.order?.orderNumber as string | undefined;
  const {
    activeIntent: qrIntent,
    displayedIntent: displayedQrIntent,
    isModalOpen: showQrModal,
    setIsModalOpen: setShowQrModal,
    openIntent: openQrIntent,
    clearIntent: clearQrIntent,
    hasResumeIntent: resumeQrBanner,
  } = usePaymentIntentSession({
    storageKey: orderNumber ? buildOrderQrIntentStorageKey(orderNumber) : null,
  });

  const handleRequestQr = async (paymentAccountId: string, amount: number) => {
    try {
      const targetOrderId = workspace.order?.id;
      if (!targetOrderId) {
        throw new Error('Missing order id for QR payment intent');
      }

      const intent = await createOrderQrPaymentIntent({
        orderId: targetOrderId,
        paymentMethodId: paymentAccountId,
        amount,
      });
      openQrIntent(intent);
      workspace.setShowPayModal(false);
    } catch {
      workspace.payOrderMutation.mutate({
        payments: [{ method: 'BANK', amount, paymentAccountId }],
      });
    }
  };

  const handlePrint = async (format: 'a4' | 'k80' | 'pdf') => {
    if (!workspace.printPayload) return;
    const mod = await import('./order/order-print');
    if (format === 'a4') mod.printOrderA4(workspace.printPayload);
    else if (format === 'k80') mod.printOrderK80(workspace.printPayload);
    else mod.printOrderPdf(workspace.printPayload);
  };

  const customerId = workspace.draft?.customerId;
  const { data: customerDetail } = useQuery({
    queryKey: ['order-customer-detail', customerId],
    queryFn: async () => {
      if (!customerId) return null;
      const res = await api.get(`/customers/${customerId}`);
      return res.data?.data ?? res.data;
    },
    enabled: !!customerId,
  });

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'F6' || !workspace.isEditing) return;
      event.preventDefault();
      setShowOrderDiscountEditor(true);
    };

    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [workspace.isEditing]);

  if (workspace.showLoading) {
    return (
      <div className="bg-background-base flex h-full min-h-[320px] w-full items-center justify-center">
        <div className="text-foreground-muted flex items-center gap-2.5 text-[13.5px] font-medium">
          <Loader2 size={16} className="text-primary-500 animate-spin" />
          Đang tải dữ liệu đơn hàng...
        </div>
      </div>
    );
  }

  if (workspace.showForbidden) {
    return (
      <div className="bg-background-base text-foreground-muted flex h-full min-h-[320px] w-full items-center justify-center text-[13.5px] font-medium">
        Đang chuyển hướng...
      </div>
    );
  }

  if (workspace.showNotFound) {
    return (
      <div className="bg-background-base flex h-full min-h-[360px] w-full flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400">
          <AlertCircle size={24} />
        </div>
        <div>
          <p className="text-foreground-base text-[15px] font-semibold">Không tìm thấy đơn hàng</p>
          <p className="text-foreground-muted mt-1 text-[13px]">
            Đơn hàng này có thể đã bị xóa hoặc bạn không còn quyền truy cập.
          </p>
        </div>
        <button type="button" onClick={workspace.handleBack} className={uiButtonSecondaryClass}>
          Quay lại danh sách
        </button>
      </div>
    );
  }

  return (
    <div className="bg-background-secondary mx-auto flex w-full min-w-0 max-w-[2400px] flex-col lg:h-full lg:min-h-0 lg:overflow-hidden">
      <OrderTopBar
        mode={mode}
        order={workspace.order}
        draft={workspace.draft}
        customerSearch={workspace.customerSearch}
        customerResults={workspace.customerResults}
        selectedCustomerName={workspace.selectedCustomerName}
        selectedCustomerPhone={workspace.selectedCustomerPhone}
        selectedCustomerAddress={workspace.selectedCustomerAddress}
        customerPoints={customerDetail?.points}
        customerDebt={customerDetail?.debtAmount}
        branchName={workspace.branchName}
        showBranch={workspace.showBranch}
        operatorName={workspace.operatorName}
        operatorCode={workspace.operatorCode}
        isEditing={workspace.isEditing}
        pendingAction={workspace.pendingAction}
        canEdit={workspace.actionFlags.canEditCurrentOrder}
        visibleProgressSteps={workspace.visibleProgressSteps}
        actionFlags={{
          ...workspace.actionFlags,
          canCancelOrder: workspace.actionFlags.canCancelOrder,
        }}
        onBack={workspace.handleBack}
        onEdit={workspace.handleStartEdit}
        onSave={workspace.handleSave}
        onCancelEdit={workspace.handleCancelEdit}
        onCustomerSearchChange={workspace.setCustomerSearch}
        onSelectCustomer={workspace.handleSelectCustomer}
        onClearCustomer={workspace.handleClearCustomer}
        onOpenPay={() => workspace.setShowPayModal(true)}
        onOpenExportStock={() => workspace.setShowExportStockModal(true)}
        onOpenRefund={() => workspace.setShowRefundModal(true)}
        onOpenReturn={() => workspace.setShowReturnModal(true)}
        onCancelOrder={async () => {
          if (!(await confirmDialog('Bạn chắc chắn muốn hủy đơn hàng này?'))) return;
          workspace.cancelOrderMutation.mutate();
        }}
        onDuplicateOrder={workspace.handleDuplicateOrder}
        onOpenPos={workspace.handleGoPos}
        customerId={workspace.draft.customerId}
        customerName={workspace.draft.customerName}
        cartItems={workspace.draft.items}
        onRemoveCustomer={workspace.handleClearCustomer}
        onSelectSuggestedService={workspace.addCatalogItem}
      />

      {resumeQrBanner || tempItemCount > 0 ? (
        <div className="border-border bg-background-base space-y-1.5 border-b px-3 py-2 sm:px-4">
          <OrderQrResumeBanner
            show={resumeQrBanner}
            intent={qrIntent}
            onOpenQr={() => setShowQrModal(true)}
            onSwitchPayment={() => {
              clearQrIntent();
              setShowQrModal(false);
              workspace.setShowPayModal(true);
            }}
          />
          <OrderTempItemBanner count={tempItemCount} />
        </div>
      ) : null}

      {/* Search & Detail Action Strip */}
      <div className="border-border bg-background-base/80 relative z-10 flex min-h-[46px] shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5 sm:px-4">
        <OrderProductSearch
          onSelect={workspace.isEditing ? workspace.addCatalogItem : () => {}}
          branchId={workspace.draft?.branchId ?? undefined}
          cartItems={workspace.draft?.items ?? []}
          isMultiSelectControlled
          isMultiSelectValue={isMultiSelect}
          onSetMultiSelect={setIsMultiSelect}
          disabled={!workspace.isEditing}
          isEditing={workspace.isEditing}
          onAddTempProduct={workspace.handleAddTempItem}
        />

        {mode === 'detail' && workspace.actionFlags.canEditCurrentOrder && !workspace.isEditing ? (
          <button
            type="button"
            onClick={workspace.handleStartEdit}
            className={`${uiButtonPrimaryClass} h-8 px-3 text-[12.5px]`}
          >
            <PencilLine size={13} />
            Cập nhật
          </button>
        ) : mode === 'detail' && workspace.isEditing ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={workspace.handleCancelEdit}
              className={`${uiButtonSecondaryClass} h-8 px-2.5 text-[12.5px]`}
            >
              <XCircle size={13} />
              Hủy sửa
            </button>
            <button
              type="button"
              onClick={workspace.handleSave}
              disabled={workspace.pendingAction}
              className={`${uiButtonPrimaryClass} h-8 px-3 text-[12.5px]`}
            >
              {workspace.pendingAction ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Save size={13} />
              )}
              Lưu cập nhật
            </button>
          </div>
        ) : null}

        {showPrintActions ? (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className={`${uiButtonSecondaryClass} h-8 shrink-0 px-2.5 text-[12.5px]`}
              >
                <Printer size={13} />
                In đơn
                <ChevronDown size={12} className="opacity-70" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={6}
                className="border-border bg-background-secondary z-50 min-w-[160px] overflow-hidden rounded-xl border p-1 shadow-xl"
              >
                <DropdownMenu.Item
                  onSelect={() => void handlePrint('a4')}
                  className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
                >
                  <Printer size={13} className="text-foreground-muted" />
                  In khổ A4
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void handlePrint('k80')}
                  className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
                >
                  <Printer size={13} className="text-foreground-muted" />
                  In K80
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void handlePrint('pdf')}
                  className="text-foreground-base hover:bg-background-tertiary focus:bg-background-tertiary flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium outline-none transition-colors"
                >
                  <Printer size={13} className="text-foreground-muted" />
                  Xuất PDF
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : null}
      </div>

      {/* Main Responsive Split: Cart (left) + Summary/History (right) */}
      <div className="grid min-w-0 grid-cols-1 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_390px] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="border-border flex min-w-0 flex-col border-b lg:min-h-0 lg:overflow-hidden lg:border-b-0 lg:border-r">
          <OrderCartSection
            draft={workspace.draft}
            branches={branches}
            orderStatus={workspace.order?.status}
            selectedRowIndex={workspace.selectedRowIndex}
            isEditing={workspace.isEditing}
            noteEditingId={noteEditingId}
            setNoteEditingId={setNoteEditingId}
            discountEditingId={discountEditingId}
            setDiscountEditingId={setDiscountEditingId}
            onChangeQuantity={workspace.handleChangeItemQuantity}
            onChangeItemDiscount={workspace.handleChangeItemDiscount}
            onChangeItemVariant={workspace.handleChangeItemVariant}
            onRemoveItem={workspace.handleRemoveItem}
            onSwapItem={
              mode === 'detail' && workspace.order?.id && !workspace.isEditing
                ? (item: any, swapKind) => {
                    if (swapKind === 'TEMP_PRODUCT') {
                      setSwapItemTarget({
                        id: item.orderItemId ?? item.id,
                        description: item.description,
                        unitPrice: item.unitPrice,
                      });
                      return;
                    }

                    setSwapGroomingTarget({
                      id: item.orderItemId ?? item.id,
                      description: item.description,
                      unitPrice: Number(item.unitPrice ?? 0),
                      quantity: Number(item.quantity ?? 1),
                      discountItem: Number(item.discountItem ?? 0),
                      petId: item.petId ?? item.groomingDetails?.petId,
                      petName: item.groomingDetails?.petName,
                      pricingRuleId:
                        item.groomingDetails?.pricingRuleId ??
                        item.groomingDetails?.pricingSnapshot?.pricingRuleId,
                      packageCode: item.groomingDetails?.packageCode,
                      sessionId: item.groomingSession?.id ?? null,
                    });
                  }
                : undefined
            }
          />
        </div>

        <div className="bg-background-secondary flex min-w-0 flex-col lg:min-h-0 lg:overflow-hidden">
          <OrderRightPanel
            mode={mode}
            subtotal={workspace.subtotal}
            discount={workspace.draft.discount}
            shippingFee={workspace.draft.shippingFee}
            vatPercent={workspace.vatPercent}
            vatAmount={workspace.vatAmount}
            onVatChange={workspace.isEditing ? (pct) => workspace.setVatPercent(pct) : undefined}
            total={workspace.total}
            isEditing={workspace.isEditing}
            isDiscountEditorOpen={showOrderDiscountEditor}
            onOpenDiscountEditor={() => setShowOrderDiscountEditor(true)}
            onCloseDiscountEditor={() => setShowOrderDiscountEditor(false)}
            onDiscountChange={workspace.handleChangeDiscount}
            onShippingFeeChange={workspace.handleChangeShippingFee}
            paymentStatus={workspace.order?.paymentStatus}
            amountPaid={workspace.amountPaid}
            remainingAmount={workspace.remainingAmount}
            notes={workspace.draft.notes}
            onNotesChange={workspace.handleChangeNotes}
            timeline={workspace.timeline as any[]}
            payments={workspace.order?.payments as any[]}
            paymentIntents={workspace.paymentIntents as any[]}
            servicePrepayments={workspace.order?.servicePrepayments as any[]}
            itemsCount={workspace.draft.items.length}
            orderStatus={workspace.order?.status}
            heldOverpayment={workspace.draft.heldOverpayment}
          />
        </div>
      </div>

      {/* Mobile / Tablet Sticky Action Bar when creating or editing */}
      {workspace.isEditing ? (
        <StickyActionBar
          className="mx-0 sm:mx-0 lg:hidden"
          isDirty
          isSaving={workspace.pendingAction}
          statusText={mode === 'create' ? 'Đang tạo đơn hàng mới' : 'Đang chỉnh sửa đơn hàng'}
          saveLabel={mode === 'create' ? 'Tạo đơn hàng' : 'Lưu cập nhật'}
          cancelLabel="Hủy"
          onCancel={mode === 'detail' ? workspace.handleCancelEdit : workspace.handleBack}
          onSave={workspace.handleSave}
        />
      ) : null}

      {/* Conditionally Mounted Lazy Modals */}
      {mode === 'detail' && workspace.showPayModal ? (
        <OrderPaymentModal
          isOpen={workspace.showPayModal}
          onClose={() => workspace.setShowPayModal(false)}
          cartTotal={workspace.paymentCollectionAmount}
          paymentMethods={workspace.visiblePaymentMethods}
          initialPayments={[]}
          minimumMethods={1}
          title="Thu tiền đơn hàng"
          description="Chọn phương thức thanh toán cho đơn Orders."
          onConfirm={(payload) => workspace.payOrderMutation.mutate({ payments: payload.payments })}
          onRequestQr={handleRequestQr}
        />
      ) : null}

      {mode === 'detail' && workspace.showExportStockModal ? (
        <ExportStockModal
          isOpen={workspace.showExportStockModal}
          onClose={() => workspace.setShowExportStockModal(false)}
          onConfirm={(payload) => workspace.exportStockMutation.mutate(payload)}
          orderNumber={workspace.order?.orderNumber || '--'}
          isPending={workspace.exportStockMutation.isPending}
          items={workspace.order?.items ?? []}
        />
      ) : null}

      {mode === 'detail' && workspace.showRefundModal ? (
        <OrderRefundModal
          isOpen={workspace.showRefundModal}
          onClose={() => workspace.setShowRefundModal(false)}
          onConfirm={(payload) => workspace.refundOrderMutation.mutate(payload)}
          orderNumber={workspace.order?.orderNumber || '--'}
          isPending={workspace.refundOrderMutation.isPending}
        />
      ) : null}

      {mode === 'detail' && workspace.showReturnModal ? (
        <OrderReturnModal
          open={workspace.showReturnModal}
          onClose={() => workspace.setShowReturnModal(false)}
          order={workspace.order}
          onConfirm={(payload) => workspace.createReturnRequestMutation.mutate(payload)}
          isLoading={workspace.createReturnRequestMutation.isPending}
          paymentMethods={workspace.visiblePaymentMethods}
        />
      ) : null}

      {displayedQrIntent && showQrModal ? (
        <QrPaymentModal
          isOpen={showQrModal}
          onClose={() => setShowQrModal(false)}
          intent={displayedQrIntent}
        />
      ) : null}

      {swapItemTarget && workspace.order?.id ? (
        <SwapTempItemModal
          isOpen={Boolean(swapItemTarget)}
          onClose={() => setSwapItemTarget(null)}
          orderId={workspace.order.id}
          itemId={swapItemTarget.id}
          itemDescription={swapItemTarget.description}
          targetUnitPrice={swapItemTarget.unitPrice}
        />
      ) : null}

      {swapGroomingTarget && workspace.order?.id ? (
        <SwapGroomingServiceModal
          isOpen={Boolean(swapGroomingTarget)}
          onClose={() => setSwapGroomingTarget(null)}
          orderId={workspace.order.id}
          itemId={swapGroomingTarget.id}
          branchId={workspace.order.branchId ?? workspace.draft.branchId}
          orderTotal={Number(workspace.order.total ?? workspace.total)}
          amountPaid={Number(workspace.order.paidAmount ?? workspace.amountPaid)}
          itemDescription={swapGroomingTarget.description}
          currentUnitPrice={swapGroomingTarget.unitPrice}
          quantity={swapGroomingTarget.quantity}
          discountItem={swapGroomingTarget.discountItem}
          petId={swapGroomingTarget.petId}
          petName={swapGroomingTarget.petName}
          pricingRuleId={swapGroomingTarget.pricingRuleId}
          packageCode={swapGroomingTarget.packageCode}
          sessionId={swapGroomingTarget.sessionId}
        />
      ) : null}

      {workspace.hotelServiceDraft ? (
        <ServiceBookingModal
          isOpen={Boolean(workspace.hotelServiceDraft)}
          onClose={() => workspace.setHotelServiceDraft(null)}
          onConfirm={workspace.handleHotelBookingConfirm}
          service={workspace.hotelServiceDraft}
          customerId={workspace.draft.customerId}
        />
      ) : null}

      {workspace.groomingServiceDraft ? (
        <OrderPetPickerModal
          isOpen={Boolean(workspace.groomingServiceDraft)}
          onClose={() => workspace.setGroomingServiceDraft(null)}
          onConfirm={workspace.handleGroomingConfirm}
          pets={workspace.selectedPets}
          title={`Chọn thú cưng cho ${workspace.groomingServiceDraft.name}`}
        />
      ) : null}

      {workspace.showHotelServiceConfirmModal ? (
        <HotelServiceConfirmModal
          isOpen={workspace.showHotelServiceConfirmModal}
          hotelItems={workspace.hotelItems}
          stays={workspace.hotelStays}
          petProfiles={workspace.selectedPets}
          paymentMethods={workspace.visiblePaymentMethods}
          cartTotalHotelLike={workspace.hotelCartTotal}
          onClose={() => workspace.setShowHotelServiceConfirmModal(false)}
          onConfirm={workspace.handleHotelServiceConfirmation}
        />
      ) : null}
    </div>
  );
}
