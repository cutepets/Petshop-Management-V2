'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { resolveProductVariantLabels } from '@petshop/shared';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { orderApi } from '@/lib/api/order.api';
import { settingsApi } from '@/lib/api/settings.api';
import { hotelApi } from '@/lib/api/hotel.api';
import { useAuthorization } from '@/hooks/useAuthorization';
import {
  calculateOrderRemainingAmount,
  resolveOrderPaymentCollectionAmount,
  resolveVisibleOrderPaymentMethods,
} from '@/app/(dashboard)/_shared/order/order-payment.utils';
import {
  buildDirectServiceCartItem,
  buildDraftCopyFromOrder,
  buildDraftFromOrder,
  buildGroomingCartItem,
  buildProductCartItem,
  buildCartLineId,
  buildHotelExtraCartItem,
  buildHotelMainDraftCartItem,
  canExportCurrentOrder,
  canPayCurrentOrder,
  canRefundCurrentOrder,
  canReturnCurrentOrder,
  canSettleCurrentOrder,
  createEmptyDraft,
  isGroomingService,
  isHotelService,
  isOrderReadonly,
  canCancelCurrentOrder,
  parseDecimalInput,
} from './order.utils';
import { buildTempCartItem } from '@/app/(dashboard)/_shared/cart/cart.builders';
import { appendSpeciesToServiceName } from '@/app/(dashboard)/_shared/cart/cart.utils';
import { resolveCartBaseUnitLabel } from '@/app/(dashboard)/_shared/cart/cart-unit-options';
import type { OrderDraft, OrderPrintPayload, OrderWorkspaceMode } from './order.types';
import { useOrderWorkspaceMutations } from './use-order-workspace-mutations';
import { useBranches } from '@/app/(dashboard)/_shared/branches/use-branches';
import {
  useCustomerDetail,
  useCustomerSearch,
  usePosProducts as useOrderProducts,
  usePosServices as useOrderServices,
} from '@/components/search/use-commerce-search';
import { buildDisplayTimeline } from './order-timeline.utils';
import { buildVisibleProgressSteps } from './order-progress.utils';
import type { HotelServiceConfirmPayload } from '@/app/(dashboard)/pos/components/HotelServiceConfirmModal';

const isExtraService = (service: any) =>
  service?.suggestionGroup === 'OTHER' ||
  service?.serviceRole === 'EXTRA' ||
  service?.pricingSnapshot?.serviceRole === 'EXTRA' ||
  service?.isSpaExtraService === true;

const isHotelExtraCartItem = (item: any) =>
  item?.type === 'hotel' &&
  (item?.hotelDetails?.serviceRole === 'EXTRA' ||
    item?.hotelDetails?.pricingSnapshot?.serviceRole === 'EXTRA');

const findMainHotelItemForPet = (items: any[], petId?: string) =>
  items.find(
    (item) =>
      item?.type === 'hotel' &&
      item?.hotelDetails?.petId === petId &&
      item?.hotelDetails?.bookingGroupKey &&
      !isHotelExtraCartItem(item),
  );

const countHotelGroupItems = (items: any[], bookingGroupKey?: string) =>
  items.filter((item) => item?.hotelDetails?.bookingGroupKey === bookingGroupKey).length;

export function useOrderWorkspace({
  mode,
  orderId,
  copyFromOrderId,
}: {
  mode: OrderWorkspaceMode;
  orderId?: string;
  copyFromOrderId?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    user,
    activeBranchId,
    isLoading: isAuthLoading,
    hasAnyPermission,
    hasPermission,
  } = useAuthorization();

  const canAccessOrders =
    mode === 'create'
      ? hasPermission('order.create')
      : hasAnyPermission(['order.read.all', 'order.read.assigned']);
  const canUpdateOrder = hasPermission('order.update');
  const canPayOrder = hasPermission('order.pay');
  const canExportStock = hasPermission('order.export_stock');
  const canSettleOrder = hasPermission('order.settle');
  const canCancelOrder = hasPermission('order.cancel') || true;
  const canRefundOrder = hasPermission('order.refund') || true; // Default to true as refund might not be in permissions yet

  const [draft, setDraft] = useState<OrderDraft>(() =>
    createEmptyDraft(activeBranchId ?? undefined),
  );
  const [isEditing, setIsEditing] = useState(mode === 'create');
  const [itemSearch, setItemSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showPayModal, setShowPayModal] = useState(false);
  const [showExportStockModal, setShowExportStockModal] = useState(false);
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showHotelServiceConfirmModal, setShowHotelServiceConfirmModal] = useState(false);
  const [hotelServiceDraft, setHotelServiceDraft] = useState<any | null>(null);
  const [groomingServiceDraft, setGroomingServiceDraft] = useState<any | null>(null);
  const [selectedRowIndex, setSelectedRowIndex] = useState(-1);
  const [pendingProductEntry, setPendingProductEntry] = useState<any | null>(null);
  const [vatPercent, setVatPercent] = useState(0);
  const initializedOrderVersionRef = useRef<string | null>(null);
  const initializedCopySourceRef = useRef<string | null>(null);
  const copySourceOrderId = mode === 'create' ? (copyFromOrderId?.trim() ?? '') : '';

  const deferredItemSearch = useDeferredValue(itemSearch);
  const deferredCustomerSearch = useDeferredValue(customerSearch);

  const { data: branches = [] } = useBranches();
  const {
    data: order,
    isLoading: isOrderLoading,
    isError: isOrderError,
    dataUpdatedAt: orderDataUpdatedAt,
  } = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => orderApi.get(orderId!),
    enabled: mode === 'detail' && Boolean(orderId),
  });
  const {
    data: copySourceOrder,
    isLoading: isCopySourceLoading,
    isError: isCopySourceError,
  } = useQuery({
    queryKey: ['order-copy-source', copySourceOrderId],
    queryFn: () => orderApi.get(copySourceOrderId),
    enabled: mode === 'create' && Boolean(copySourceOrderId),
    retry: false,
  });
  const { data: paymentMethods = [] } = useQuery({
    queryKey: ['settings', 'payment-methods'],
    queryFn: () => settingsApi.getPaymentMethods(),
    staleTime: 30_000,
  });
  const { data: hotelStays = [] } = useQuery({
    queryKey: ['stays'],
    queryFn: hotelApi.getStays,
    staleTime: 10_000,
  });
  const { data: timeline = [] } = useQuery({
    queryKey: ['order-timeline', orderId],
    queryFn: () => orderApi.getTimeline(orderId!),
    enabled: mode === 'detail' && Boolean(orderId),
  });
  const { data: paymentIntents = [] } = useQuery({
    queryKey: ['order-payment-intents', orderId],
    queryFn: () => orderApi.listPaymentIntents(orderId!),
    enabled: mode === 'detail' && Boolean(orderId),
  });
  const { data: customerResults = [] } = useCustomerSearch(deferredCustomerSearch);
  const { data: customerDetail } = useCustomerDetail(draft.customerId);
  const { data: productResults = [] } = useOrderProducts(deferredItemSearch);
  const { data: serviceResults = [] } = useOrderServices(deferredItemSearch);

  useEffect(() => {
    if (isAuthLoading || canAccessOrders) return;
    router.replace('/dashboard');
  }, [canAccessOrders, isAuthLoading, router]);

  useEffect(() => {
    if (mode !== 'detail' || !order) return;
    const orderVersion = `${order.id}:${order.updatedAt ?? order.createdAt ?? ''}:${orderDataUpdatedAt}`;
    if (initializedOrderVersionRef.current === orderVersion && isEditing) return;
    if (initializedOrderVersionRef.current === orderVersion && draft.items.length > 0) return;
    setDraft(buildDraftFromOrder(order));
    setIsEditing(false);
    initializedOrderVersionRef.current = orderVersion;
  }, [draft.items.length, isEditing, mode, order, orderDataUpdatedAt]);

  useEffect(() => {
    if (mode !== 'create' || !copySourceOrderId || !copySourceOrder) return;
    if (initializedCopySourceRef.current === copySourceOrderId) return;

    setDraft(buildDraftCopyFromOrder(copySourceOrder));
    setIsEditing(true);
    initializedCopySourceRef.current = copySourceOrderId;
    toast.success('Đã sao chép đơn hàng sang đơn mới');
  }, [copySourceOrderId, copySourceOrder, mode]);

  useEffect(() => {
    if (mode !== 'create' || !copySourceOrderId || !isCopySourceError) return;
    toast.error('Không thể sao chép đơn hàng nguồn');
  }, [copySourceOrderId, isCopySourceError, mode]);

  const orderNeedsBranch = (items: any[]) =>
    items.some((item) => item.productVariantId || (item.variants && item.variants.length > 0));

  useEffect(() => {
    if (mode !== 'create' || draft.branchId || !activeBranchId) return;
    if (draft.items.length > 0 && !orderNeedsBranch(draft.items)) return;
    setDraft((current) => ({ ...current, branchId: activeBranchId }));
  }, [activeBranchId, draft.branchId, draft.items, mode]);

  useEffect(() => {
    setSelectedRowIndex((current) => {
      if (draft.items.length === 0) return -1;
      if (current < 0) return 0;
      return Math.min(current, draft.items.length - 1);
    });
  }, [draft.items.length]);

  // ── Derived timeline & progress (delegated to utils) ──────────────────────
  const displayTimeline = useMemo(
    () => buildDisplayTimeline(mode, order, timeline),
    [mode, order, timeline],
  );

  const branchName = useMemo(
    () =>
      branches.find((branch: any) => branch.id === (order?.branchId ?? draft.branchId))?.name ??
      'Chưa chọn chi nhánh',
    [branches, draft.branchId, order?.branchId],
  );

  const showBranch = useMemo(() => {
    if (mode === 'detail' && order?.branchId) return true;
    const items = mode === 'detail' ? (order?.items ?? []) : draft.items;
    return items.some(
      (item: any) => item.productVariantId || (item.variants && item.variants.length > 0),
    );
  }, [mode, order?.branchId, order?.items, draft.items]);

  const operatorName = user?.fullName || user?.username || 'NHÂN VIÊN';
  const operatorCode = user?.username || '';

  const visibleProgressSteps = useMemo(
    () => buildVisibleProgressSteps(mode, order, displayTimeline),
    [mode, order, displayTimeline],
  );

  const subtotal = useMemo(
    () =>
      draft.items.reduce(
        (sum, item) =>
          sum +
          Number(item.unitPrice || 0) * Number(item.quantity || 0) -
          Number(item.discountItem || 0),
        0,
      ),
    [draft.items],
  );
  const vatAmount = useMemo(
    () => Math.round(((subtotal + draft.shippingFee - draft.discount) * vatPercent) / 100),
    [subtotal, draft.shippingFee, draft.discount, vatPercent],
  );
  const total = Math.max(0, subtotal + draft.shippingFee - draft.discount + vatAmount);
  const amountPaid = Number(order?.paidAmount ?? order?.amountPaid ?? 0);
  const remainingAmount = calculateOrderRemainingAmount(total, amountPaid);
  const paymentCollectionAmount = resolveOrderPaymentCollectionAmount({
    total,
    paidAmount: amountPaid,
  });
  const hasServiceItems = draft.items.some(
    (item) => item.type === 'grooming' || item.type === 'hotel',
  );
  const hotelItems = useMemo(
    () => draft.items.filter((item) => item.type === 'hotel' || Boolean(item.hotelDetails)),
    [draft.items],
  );
  const hasHotelItems = hotelItems.length > 0;
  const hotelCartTotal = useMemo(
    () =>
      hotelItems.reduce(
        (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0),
        0,
      ),
    [hotelItems],
  );
  const hotelPetIds = useMemo(
    () =>
      Array.from(
        new Set(
          hotelItems
            .map((item) => item.hotelDetails?.petId ?? item.petId)
            .filter((petId): petId is string => Boolean(petId)),
        ),
      ),
    [hotelItems],
  );
  const visiblePaymentMethods = useMemo(
    () =>
      resolveVisibleOrderPaymentMethods(paymentMethods, {
        branchId: order?.branchId ?? draft.branchId,
        paidAmount: amountPaid,
        total,
      }),
    [amountPaid, draft.branchId, order?.branchId, paymentMethods, total],
  );
  const productMatches = useMemo(
    () => (deferredItemSearch.trim() ? (productResults as any[]).slice(0, 10) : []),
    [deferredItemSearch, productResults],
  );
  const serviceMatches = useMemo(
    () => (deferredItemSearch.trim() ? (serviceResults as any[]).slice(0, 8) : []),
    [deferredItemSearch, serviceResults],
  );
  const selectedPets = (customerDetail?.pets as any[]) ?? [];
  const selectedCustomerName =
    customerDetail?.fullName || customerDetail?.name || draft.customerName;
  const selectedCustomerPhone = customerDetail?.phone || order?.customer?.phone || '';
  const selectedCustomerAddress = customerDetail?.address || order?.customer?.address || '';
  const canEditCurrentOrder =
    mode === 'detail' &&
    canUpdateOrder &&
    !isOrderReadonly(order?.status) &&
    !order?.stockExportedAt;
  const actionFlags = {
    canAccessOrders,
    canUpdateOrder,
    canPayOrder,
    canExportStock,
    canSettleOrder,
    canEditCurrentOrder,
    canExportCurrentOrder: mode === 'detail' && canExportCurrentOrder(order, canExportStock),
    canCancelOrder: mode === 'detail' && canCancelCurrentOrder(order, canCancelOrder),
    canSettleCurrentOrder:
      mode === 'detail' && canSettleCurrentOrder(order, canSettleOrder, hasServiceItems),
    canPayCurrentOrder: mode === 'detail' && canPayCurrentOrder(order, canPayOrder),
    canRefundCurrentOrder: mode === 'detail' && canRefundCurrentOrder(order, canRefundOrder),
    canReturnCurrentOrder: mode === 'detail' && canReturnCurrentOrder(order, canRefundOrder),
    isOrderReadonly: isOrderReadonly(order?.status),
  };

  const {
    pendingAction,
    createOrderMutation,
    updateOrderMutation,
    payOrderMutation,
    exportStockMutation,
    settleOrderMutation,
    cancelOrderMutation,
    refundOrderMutation,
    createReturnRequestMutation,
  } = useOrderWorkspaceMutations({
    orderId,
    draft,
    router,
    queryClient,
    initializedOrderVersionRef,
    setDraft,
    setIsEditing,
    setShowPayModal,
    setShowExportStockModal,
    setShowSettleModal,
    setShowRefundModal,
    setShowReturnModal,
  });

  const mergeItemIntoDraft = (item: any) => {
    setDraft((current) => {
      const mergeableTypes = new Set(['product', 'service']);
      const existingIndex = mergeableTypes.has(item.type)
        ? current.items.findIndex((entry) => entry.id === item.id && entry.type === item.type)
        : -1;

      if (existingIndex >= 0) {
        setSelectedRowIndex(existingIndex);
        const nextItems = [...current.items];
        nextItems[existingIndex] = {
          ...nextItems[existingIndex],
          quantity: Number(nextItems[existingIndex].quantity || 0) + Number(item.quantity || 1),
        };
        return { ...current, items: nextItems };
      }

      setSelectedRowIndex(current.items.length);
      return { ...current, items: [...current.items, item] };
    });
  };

  const addCatalogItem = (entry: any, _petId?: string, _petName?: string) => {
    if (!isEditing) return;

    if (entry.entryType?.startsWith('product') || entry.productId) {
      mergeItemIntoDraft(buildProductCartItem(entry));
      setItemSearch('');
      return;
    }

    if (isHotelService(entry)) {
      if (!draft.customerId) {
        toast.error('Cần chọn khách hàng trước khi thêm dịch vụ hotel');
        return;
      }
      if (_petId) {
        const mainHotelItem = isExtraService(entry)
          ? findMainHotelItemForPet(draft.items, _petId)
          : null;
        if (isExtraService(entry) && !mainHotelItem) {
          toast.error('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
          return;
        }
        const cartItem = mainHotelItem
          ? buildHotelExtraCartItem(
              entry,
              mainHotelItem,
              countHotelGroupItems(draft.items, mainHotelItem.hotelDetails?.bookingGroupKey),
              _petName,
            )
          : buildHotelMainDraftCartItem(entry, _petId, _petName);
        if (_petName) cartItem.itemNotes = `Thú cưng: ${_petName}`;
        mergeItemIntoDraft(cartItem);
        setItemSearch('');
        toast.success('Đã thêm dịch vụ lưu chuồng vào giỏ');
        return;
      }
      if (isExtraService(entry)) {
        toast.error('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
        return;
      }
      setHotelServiceDraft(entry);
      return;
    }

    if (isGroomingService(entry)) {
      if (!draft.customerId) {
        toast.error('Cần chọn khách hàng trước khi thêm dịch vụ grooming');
        return;
      }
      if (_petId) {
        const cartItem = buildGroomingCartItem(entry, _petId, _petName);
        if (_petName) cartItem.itemNotes = `Thú cưng: ${_petName}`;
        mergeItemIntoDraft(cartItem);
        setItemSearch('');
        toast.success('Đã thêm dịch vụ vào giỏ');
        return;
      }
      setGroomingServiceDraft(entry);
      return;
    }

    mergeItemIntoDraft(buildDirectServiceCartItem(entry));
    setItemSearch('');
  };

  const handleSelectProductVariant = (variant: any) => {
    if (!pendingProductEntry || !isEditing) {
      setPendingProductEntry(null);
      return;
    }

    const resolvedVariant = resolveProductVariantLabels(
      pendingProductEntry.productName ?? pendingProductEntry.name,
      variant,
    );

    const variantEntry = {
      ...pendingProductEntry,
      id: `product:${pendingProductEntry.productId}:${variant.id}`,
      entryId: `product:${pendingProductEntry.productId}:${variant.id}`,
      entryType: 'product-variant',
      productVariantId: variant.id,
      variantLabel: resolvedVariant.variantLabel ?? undefined,
      unitLabel: resolvedVariant.unitLabel ?? undefined,
      displayName:
        variant.displayName ?? resolvedVariant.displayName ?? pendingProductEntry.displayName,
      sku: variant.sku ?? pendingProductEntry.sku,
      barcode: variant.barcode ?? pendingProductEntry.barcode,
      image: variant.image ?? pendingProductEntry.image,
      price: variant.sellingPrice ?? variant.price ?? pendingProductEntry.sellingPrice,
      sellingPrice: variant.sellingPrice ?? variant.price ?? pendingProductEntry.sellingPrice,
    };

    mergeItemIntoDraft(buildProductCartItem(variantEntry));
    setPendingProductEntry(null);
    setItemSearch('');
  };

  const handleCloseVariantSelector = () => {
    setPendingProductEntry(null);
  };

  const handleHotelBookingConfirm = (payload: any) => {
    const service = hotelServiceDraft;
    const details = payload?.details;
    const preview = details?.pricingPreview;
    const bookingGroupKey = `hotel-${service?.id ?? 'service'}-${details?.petId}-${Date.now()}`;
    const selectedPet = selectedPets.find((pet) => pet.id === details?.petId);
    const chargeLines = Array.isArray(preview?.chargeLines) ? preview.chargeLines : [];

    if (service && chargeLines.length > 0) {
      chargeLines.forEach((line: any, index: number) => {
        mergeItemIntoDraft({
          ...buildDirectServiceCartItem(service, details.petId, selectedPet?.name),
          id: buildCartLineId('hotel', service.id, details.petId, bookingGroupKey, index),
          description: appendSpeciesToServiceName(line.label || service.name, service),
          quantity: Number(line.quantityDays ?? 1),
          unitPrice: Number(line.unitPrice ?? service?.sellingPrice ?? service?.price ?? 0),
          hotelDetails: {
            petId: details.petId,
            checkIn: details.checkIn,
            checkOut: details.checkOut,
            serviceRole: 'MAIN',
            lineType: details.lineType ?? line.dayType ?? 'REGULAR',
            bookingGroupKey,
            chargeLineIndex: index,
            chargeLineLabel: line.label,
            chargeDayType: line.dayType,
            chargeQuantityDays: Number(line.quantityDays ?? 1),
            chargeUnitPrice: Number(line.unitPrice ?? 0),
            chargeSubtotal: Number(line.subtotal ?? 0),
            chargeWeightBandId: preview?.weightBand?.id ?? null,
            chargeWeightBandLabel: preview?.weightBand?.label ?? null,
            pricingPreview: preview,
          },
        });
      });
    } else if (service) {
      mergeItemIntoDraft({
        ...buildDirectServiceCartItem(service, details?.petId, selectedPet?.name),
        hotelDetails: {
          petId: details.petId,
          checkIn: details.checkIn,
          checkOut: details.checkOut,
          serviceRole: 'MAIN',
          lineType: details.lineType ?? 'REGULAR',
          weightBandId: details.weightBandId ?? null,
          weightBandLabel: details.weightBandLabel ?? null,
          pricingPreview: preview,
        },
      });
    }

    setHotelServiceDraft(null);
    setItemSearch('');
  };

  const handleGroomingConfirm = ({ petId, petName }: { petId: string; petName?: string }) => {
    if (!groomingServiceDraft) return;
    mergeItemIntoDraft(buildGroomingCartItem(groomingServiceDraft, petId, petName));
    setGroomingServiceDraft(null);
    setItemSearch('');
  };

  const handleAddTempItem = (item: {
    description: string;
    quantity: number;
    unitPrice: number;
  }) => {
    if (!isEditing) return;
    mergeItemIntoDraft(buildTempCartItem(item));
  };

  const handleSave = () => {
    if (draft.items.length === 0) {
      toast.error('Đơn hàng phải có ít nhất một sản phẩm hoặc dịch vụ');
      return;
    }

    if (mode === 'create' && hasHotelItems) {
      if (hotelPetIds.length === 0) {
        toast.error('Cần gắn pet cho tất cả dịch vụ hotel trước khi lưu đơn.');
        return;
      }

      setShowHotelServiceConfirmModal(true);
      return;
    }

    if (mode === 'create') {
      createOrderMutation.mutate(undefined);
      return;
    }

    updateOrderMutation.mutate(undefined);
  };

  const handleCancelEdit = () => {
    if (!order) return;
    setDraft(buildDraftFromOrder(order));
    setIsEditing(false);
  };

  const showLoading =
    isAuthLoading ||
    (mode === 'detail' && isOrderLoading) ||
    (mode === 'create' && Boolean(copySourceOrderId) && isCopySourceLoading);
  const showForbidden = !showLoading && !canAccessOrders;
  const showNotFound = mode === 'detail' && !showLoading && (isOrderError || !order);
  const canKeepCredit = Boolean(order?.customer?.id ?? draft.customerId);

  const handleHotelServiceConfirmation = (payload: HotelServiceConfirmPayload) => {
    const assignmentMap = new Map(
      payload.petAssignments.map((assignment) => [assignment.petId, assignment] as const),
    );
    const nextDraft: OrderDraft = {
      ...draft,
      hotelCheckInConfirmation: payload,
      items: draft.items.map((item) => {
        const petId = item.hotelDetails?.petId ?? item.petId;
        const assignment = petId ? assignmentMap.get(petId) : undefined;
        if (!assignment || !item.hotelDetails) return item;

        return {
          ...item,
          hotelDetails: {
            ...item.hotelDetails,
            petId: item.hotelDetails.petId,
            checkInNow: true,
            checkedInAt: payload.checkedInAt,
            slotIndex: assignment.slotIndex,
            estimatedCheckOut: assignment.estimatedCheckOut,
            accessories: assignment.accessories,
            notes: assignment.notes,
          },
        };
      }) as typeof draft.items,
    };

    setDraft(nextDraft);
    setShowHotelServiceConfirmModal(false);

    if (mode === 'create') {
      createOrderMutation.mutate(nextDraft);
      return;
    }

    updateOrderMutation.mutate(nextDraft);
  };

  const printPayload = useMemo<OrderPrintPayload | null>(() => {
    if (mode !== 'detail' || !order) return null;
    return {
      order,
      branchName,
      customerName: selectedCustomerName || 'Khách lẻ',
      customerPhone: selectedCustomerPhone || undefined,
      items: draft.items,
      subtotal,
      discount: draft.discount,
      shippingFee: draft.shippingFee,
      total,
      amountPaid,
      remainingAmount,
      notes: draft.notes,
      paymentStatus: order?.paymentStatus,
      orderStatus: order?.status,
    };
  }, [
    amountPaid,
    branchName,
    draft.discount,
    draft.items,
    draft.notes,
    draft.shippingFee,
    mode,
    order,
    remainingAmount,
    selectedCustomerName,
    selectedCustomerPhone,
    subtotal,
    total,
  ]);

  return {
    mode,
    orderId,
    order,
    draft,
    visibleProgressSteps,
    setDraft,
    itemSearch,
    setItemSearch,
    customerSearch,
    setCustomerSearch,
    isEditing,
    setIsEditing,
    showPayModal,
    setShowPayModal,
    showExportStockModal,
    setShowExportStockModal,
    showSettleModal,
    setShowSettleModal,
    showRefundModal,
    setShowRefundModal,
    showReturnModal,
    setShowReturnModal,
    showHotelServiceConfirmModal,
    setShowHotelServiceConfirmModal,
    hotelServiceDraft,
    setHotelServiceDraft,
    groomingServiceDraft,
    setGroomingServiceDraft,
    branches,
    timeline: displayTimeline,
    paymentIntents,
    customerResults,
    customerDetail,
    productMatches,
    serviceMatches,
    selectedPets,
    selectedCustomerName,
    selectedCustomerPhone,
    selectedCustomerAddress,
    branchName,
    showBranch,
    operatorName,
    operatorCode,
    subtotal,
    vatPercent,
    vatAmount,
    setVatPercent,
    total,
    amountPaid,
    remainingAmount,
    paymentCollectionAmount,
    hasHotelItems,
    hotelItems,
    hotelStays,
    hotelCartTotal,
    selectedRowIndex,
    setSelectedRowIndex,
    visiblePaymentMethods,
    actionFlags,
    pendingAction,
    showLoading,
    showForbidden,
    showNotFound,
    printPayload,
    canKeepCredit,
    payOrderMutation,
    exportStockMutation,
    settleOrderMutation,
    cancelOrderMutation,
    refundOrderMutation,
    createReturnRequestMutation,
    addCatalogItem,
    handleAddTempItem,
    handleHotelBookingConfirm,
    handleHotelServiceConfirmation,
    handleGroomingConfirm,
    handleSave,
    handleCancelEdit,
    handleBack: () => router.push('/orders'),
    handleGoPos: () => router.push('/pos'),
    handleDuplicateOrder: () => {
      const sourceId = order?.id ?? orderId;
      if (!sourceId) return;
      router.push(`/orders/new?copyFrom=${encodeURIComponent(sourceId)}`);
    },
    handleStartEdit: () => {
      if (!canEditCurrentOrder) return;
      setIsEditing(true);
    },
    handleSelectCustomer: (customer: any) => {
      setDraft((current) => ({
        ...current,
        customerId: customer.id,
        customerName: customer.fullName || customer.name || 'Khách lẻ',
      }));
      setCustomerSearch('');
    },
    handleClearCustomer: () => {
      setDraft((current) => ({ ...current, customerId: undefined, customerName: 'Khách lẻ' }));
      setCustomerSearch('');
    },
    handleChangeBranch: (branchId?: string) => setDraft((current) => ({ ...current, branchId })),
    handleChangeCustomerName: (customerName: string) =>
      setDraft((current) => ({ ...current, customerName })),
    handleChangeDiscount: (discount: number) =>
      setDraft((current) => ({
        ...current,
        discount: Math.max(0, discount),
      })),
    handleChangeShippingFee: (value: string) =>
      setDraft((current) => ({
        ...current,
        shippingFee: Math.max(0, parseDecimalInput(value, current.shippingFee)),
      })),
    handleChangeNotes: (notes: string) => setDraft((current) => ({ ...current, notes })),
    handleChangeItemQuantity: (index: number, value: string) =>
      setDraft((current) => ({
        ...current,
        items: current.items.map((entry, itemIndex) =>
          itemIndex === index
            ? {
                ...entry,
                quantity: Math.max(
                  entry.type === 'hotel' && !isHotelExtraCartItem(entry) ? 0.5 : 1,
                  parseDecimalInput(value, entry.quantity),
                ),
              }
            : entry,
        ),
      })),
    handleChangeItemUnitPrice: (index: number, value: string) =>
      setDraft((current) => ({
        ...current,
        items: current.items.map((entry, itemIndex) =>
          itemIndex === index
            ? {
                ...entry,
                unitPrice: Math.max(0, parseDecimalInput(value, entry.unitPrice)),
              }
            : entry,
        ),
      })),
    handleChangeItemDiscount: (index: number, value: string) =>
      setDraft((current) => ({
        ...current,
        items: current.items.map((entry, itemIndex) =>
          itemIndex === index
            ? {
                ...entry,
                discountItem: Math.max(0, parseDecimalInput(value, entry.discountItem ?? 0)),
              }
            : entry,
        ),
      })),
    handleChangeItemVariant: (index: number, variantId: string) =>
      setDraft((current) => ({
        ...current,
        items: current.items.map((entry, itemIndex) => {
          if (itemIndex !== index) return entry;

          if (variantId === 'base') {
            const baseSku = entry.baseSku ?? entry.sku;
            const baseUnitPrice = entry.baseUnitPrice ?? entry.unitPrice;
            const baseUnit = resolveCartBaseUnitLabel({
              item: entry as any,
              fallbackLabel: entry.unit,
              isCurrentConversion: Boolean(entry.unitLabel),
            });
            return {
              ...entry,
              productVariantId: undefined,
              variantLabel: undefined,
              unitLabel: undefined,
              variantName: undefined,
              sku: baseSku,
              unit: baseUnit,
              unitPrice: baseUnitPrice,
              baseSku,
              baseUnitPrice,
              baseUnit,
            };
          }

          if (entry.variants) {
            let variant: any = entry.variants.find((v: any) => v.id === variantId);
            if (!variant) {
              for (const v of entry.variants as any[]) {
                if (v.children) {
                  const child = v.children.find((ch: any) => ch.id === variantId);
                  if (child) {
                    variant = child;
                    break;
                  }
                }
              }
            }

            if (variant) {
              const productName = entry.description ?? '';
              const normalizedProductName = `${productName}`.trim().toLowerCase();
              const { variantLabel: rVariantLabel, unitLabel: rUnitLabel } =
                resolveProductVariantLabels(productName, variant);
              const variantLabel =
                rVariantLabel && rVariantLabel.trim().toLowerCase() !== normalizedProductName
                  ? rVariantLabel
                  : undefined;

              const unitLabel = rUnitLabel ?? undefined;
              const variantName =
                [variantLabel, unitLabel].filter(Boolean).join(' • ') || undefined;

              const baseSku = entry.baseSku ?? entry.sku;
              const baseUnitPrice = entry.baseUnitPrice ?? entry.unitPrice;
              const baseUnit = resolveCartBaseUnitLabel({
                item: entry as any,
                fallbackLabel: entry.unit,
                isCurrentConversion: Boolean(entry.unitLabel),
              });

              return {
                ...entry,
                productVariantId: variant.id,
                variantName,
                variantLabel,
                unitLabel,
                sku: variant.sku ?? baseSku,
                unitPrice: variant.sellingPrice ?? variant.price ?? baseUnitPrice,
                unit: unitLabel ?? baseUnit,
                image: variant.image ?? entry.image,
                baseSku,
                baseUnitPrice,
                baseUnit,
              };
            }
          }
          return entry;
        }),
      })),
    handleRemoveItem: (index: number) =>
      setDraft((current) => {
        setSelectedRowIndex((selectedIndex) => {
          const nextLength = current.items.length - 1;
          if (nextLength <= 0) return -1;
          if (selectedIndex > index) return selectedIndex - 1;
          if (selectedIndex === index) return Math.max(0, index - 1);
          return Math.min(selectedIndex, nextLength - 1);
        });

        return {
          ...current,
          items: current.items.filter((_, itemIndex) => itemIndex !== index),
        };
      }),
    pendingProductEntry,
    handleSelectProductVariant,
    handleCloseVariantSelector,
  };
}
