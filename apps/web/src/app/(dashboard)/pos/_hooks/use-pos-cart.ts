/**
 * use-pos-cart - Cart management hook for POS.
 */

import { useState, useCallback } from 'react';
import { customToast as toast } from '@/components/ui/toast-with-copy';
import { parseConversionRate, resolveProductVariantLabels } from '@petshop/shared';
import {
  isHotelService,
  isGroomingService,
  isCatalogService,
  getCartQuantityStep,
} from '@/app/(dashboard)/_shared/cart/cart.utils';
import {
  buildCartLineId,
  buildDirectServiceCartItem,
  buildHotelExtraCartItem,
  buildHotelMainDraftCartItem,
  buildGroomingCartItem,
} from '@/app/(dashboard)/_shared/cart/cart.builders';
import { usePosStore, useActiveTab } from '@/stores/pos.store';

const isExtraService = (service: any) =>
  service?.suggestionGroup === 'OTHER' ||
  service?.serviceRole === 'EXTRA' ||
  service?.pricingSnapshot?.serviceRole === 'EXTRA' ||
  service?.isSpaExtraService === true;

const isHotelExtraCartItem = (item: any) =>
  item?.type === 'hotel' &&
  (item?.hotelDetails?.serviceRole === 'EXTRA' ||
    item?.hotelDetails?.pricingSnapshot?.serviceRole === 'EXTRA');

const findMainHotelItemForPet = (cart: any[], petId?: string) =>
  cart.find(
    (item) =>
      item?.type === 'hotel' &&
      item?.hotelDetails?.petId === petId &&
      item?.hotelDetails?.bookingGroupKey &&
      !isHotelExtraCartItem(item),
  );

const countHotelGroupItems = (cart: any[], bookingGroupKey?: string) =>
  cart.filter((item) => item?.hotelDetails?.bookingGroupKey === bookingGroupKey).length;

const isConversionVariant = (variant: any) => parseConversionRate(variant?.conversions) !== null;

export const findReplaceableMainSpaCartItem = (cart: any[], service: any, petId: string) => {
  if (!isGroomingService(service) || isExtraService(service)) return undefined;

  return cart.find((item) => {
    const itemPetId = item?.groomingDetails?.petId ?? item?.petId;
    const serviceRole =
      item?.groomingDetails?.serviceRole ?? item?.pricingSnapshot?.serviceRole ?? 'MAIN';

    return item?.type === 'grooming' && itemPetId === petId && serviceRole !== 'EXTRA';
  });
};

export function buildPosProductCartItem(item: any) {
  const productId = item.productId ?? item.id;
  const productVariantId = item.productVariantId;
  const unitPrice = item.sellingPrice ?? item.price ?? 0;
  const productName = item.productName ?? item.name;
  const normalizedProductName = `${productName ?? ''}`.trim().toLowerCase();
  const resolvedLabels = resolveProductVariantLabels(productName, {
    variantLabel: item.variantLabel,
    unitLabel: item.unitLabel,
  });
  const variantLabel =
    resolvedLabels.variantLabel &&
    resolvedLabels.variantLabel.trim().toLowerCase() !== normalizedProductName
      ? resolvedLabels.variantLabel
      : undefined;
  const unitLabel = resolvedLabels.unitLabel ?? undefined;
  const variantName = [variantLabel, unitLabel].filter(Boolean).join(' • ') || undefined;
  const baseUnit = item.baseUnit ?? item.productUnit ?? 'cai';
  const baseSku = item.baseSku ?? item.productSku ?? item.sku;
  const baseUnitPrice = item.baseProductPrice ?? unitPrice;
  const rawVariants = Array.isArray(item.variants) ? item.variants : undefined;
  const variants =
    rawVariants && rawVariants.some((variant: any) => !isConversionVariant(variant))
      ? rawVariants
      : rawVariants
        ? [
            {
              id: 'base',
              sku: baseSku,
              unit: baseUnit,
              price: baseUnitPrice,
              sellingPrice: baseUnitPrice,
              priceBookPrices: item.baseProductPriceBookPrices ?? item.priceBookPrices,
            },
            ...rawVariants,
          ]
        : undefined;

  return {
    id: buildCartLineId('product', productId, productVariantId ?? 'base'),
    productId,
    productVariantId,
    description: productName,
    sku: item.sku,
    barcode: item.barcode,
    unitPrice,
    type: 'product',
    image: item.image,
    unit: unitLabel ?? item.unit ?? baseUnit,
    priceBookPrices: item.priceBookPrices,
    basePriceBookPrices: item.baseProductPriceBookPrices ?? item.priceBookPrices,
    variants,
    variantName,
    variantLabel,
    unitLabel,
    baseSku,
    baseUnitPrice,
    baseUnit,
    stock: item.stock,
    availableStock: item.availableStock,
    trading: item.trading,
    reserved: item.reserved,
    branchStocks: item.branchStocks,
  };
}

export function usePosCart() {
  const store = usePosStore();
  const activeTab = useActiveTab();

  const [showHotelCheckout, setShowHotelCheckout] = useState(false);
  const [selectedHotelPetId, setSelectedHotelPetId] = useState<string | undefined>();
  const [noteEditingId, setNoteEditingId] = useState<string | null>(null);
  const [discountEditingId, setDiscountEditingId] = useState<string | null>(null);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number>(-1);
  const [lastAddedItemId, setLastAddedItemId] = useState<string | null>(null);

  const flashItem = useCallback((id: string) => {
    setLastAddedItemId(id);
    setTimeout(() => setLastAddedItemId(null), 700);
  }, []);

  const handleAddItem = useCallback(
    (item: any) => {
      const activePetId = activeTab?.activePetIds?.[0];
      const cart = activeTab?.cart ?? [];

      if (item.entryType === 'combo' || item.comboId) {
        const cartItem = {
          id: `combo:${item.comboId}:${item.comboVersionId ?? 'published'}`,
          comboId: item.comboId,
          comboVersionId: item.comboVersionId,
          description: `Combo: ${item.name ?? item.description}`,
          sku: item.code ?? item.sku,
          unitPrice: item.sellingPrice ?? item.price ?? 0,
          type: 'combo',
          unit: 'Combo',
          image: item.image,
          availableStock: item.availableStock,
          branchStocks: item.branchStocks,
          comboAvailability: item.comboAvailability,
          components: item.components,
        };
        store.addItem(cartItem as any);
        flashItem(cartItem.id);
        return;
      }

      if (isHotelService(item)) {
        const resolvedPetId = item.petId ?? item.petSnapshot?.id ?? activePetId;
        if (isExtraService(item)) {
          const mainHotelItem = findMainHotelItemForPet(cart, resolvedPetId);
          if (!mainHotelItem) {
            toast.error('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
            return;
          }
          const cartItem = buildHotelExtraCartItem(
            item,
            mainHotelItem,
            countHotelGroupItems(cart, mainHotelItem.hotelDetails?.bookingGroupKey),
          );
          store.addItem(cartItem);
          flashItem(cartItem.id);
          toast.success('Da them dịch vụ phu hotel vao gio');
          return;
        }
        const cartItem = buildHotelMainDraftCartItem(item, resolvedPetId);
        store.addItem(cartItem);
        flashItem(cartItem.id);
        toast.success('Da them dịch vụ vao gio');
        return;
      }

      if (isGroomingService(item)) {
        const cartItem = buildGroomingCartItem(
          item,
          item.petId ?? item.petSnapshot?.id ?? activePetId,
        );
        store.addItem(cartItem);
        flashItem(cartItem.id);
        toast.success('Da them dịch vụ vao gio');
        return;
      }

      if (isCatalogService(item)) {
        const cartItem = buildDirectServiceCartItem(
          item,
          item.petId ?? item.petSnapshot?.id ?? activePetId,
        );
        store.addItem(cartItem);
        flashItem(cartItem.id);
        toast.success('Da them dịch vụ vao gio');
        return;
      }

      const cartItem = buildPosProductCartItem(item);
      store.addItem(cartItem as any);
      flashItem(cartItem.id);
    },
    [activeTab?.activePetIds, activeTab?.cart, flashItem, store],
  );

  const handleSelectSuggestedService = useCallback(
    (service: any, petId: string, petName?: string) => {
      const cart = store.tabs.find((t) => t.id === store.activeTabId)?.cart ?? [];
      const isRepeatableService = isExtraService(service);
      const replaceableMainSpaItem = findReplaceableMainSpaCartItem(cart, service, petId);
      const isDuplicate =
        !isRepeatableService &&
        !replaceableMainSpaItem &&
        cart.some(
          (item) =>
            item.petId === petId &&
            (item.serviceId === service.id ||
              (item.sku && service.sku && item.sku === service.sku) ||
              item.description === service.name ||
              (item.type === 'hotel' && service.suggestionKind === 'HOTEL') ||
              (item.type === 'grooming' && service.suggestionKind === 'SPA')),
        );

      if (isDuplicate) {
        toast.warning(`Dịch vụ "${service.name}" da co trong gio hang.`);
        return;
      }

      if (isHotelService(service)) {
        const mainHotelItem = isExtraService(service) ? findMainHotelItemForPet(cart, petId) : null;
        if (isExtraService(service) && !mainHotelItem) {
          toast.error('Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính.');
          return;
        }
        const cartItem = mainHotelItem
          ? buildHotelExtraCartItem(
              service,
              mainHotelItem,
              countHotelGroupItems(cart, mainHotelItem.hotelDetails?.bookingGroupKey),
              petName,
            )
          : buildHotelMainDraftCartItem(service, petId, petName);
        if (petName) cartItem.itemNotes = `Thu cung: ${petName}`;
        store.addItem(cartItem as any);
        toast.success('Da them dịch vụ luu chuong vao gio');
        return;
      }

      const cartItem = buildGroomingCartItem(service, petId);
      if (petName) cartItem.itemNotes = `Thu cung: ${petName}`;
      if (replaceableMainSpaItem) {
        store.removeItem(replaceableMainSpaItem.id);
        store.addItem(cartItem);
        toast.success('Đã đổi dịch vụ spa trong gio');
        return;
      }
      store.addItem(cartItem);
      toast.success('Da them dịch vụ vao gio');
    },
    [store],
  );

  const navigateRowUp = useCallback(() => {
    if (!activeTab || activeTab.cart.length === 0) return;
    setSelectedRowIndex((prev) => {
      const next = prev > 0 ? prev - 1 : 0;
      document
        .getElementById(`cart-row-${activeTab.cart[next].id}`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return next;
    });
  }, [activeTab]);

  const navigateRowDown = useCallback(() => {
    if (!activeTab || activeTab.cart.length === 0) return;
    setSelectedRowIndex((prev) => {
      const next = prev < activeTab.cart.length - 1 ? prev + 1 : activeTab.cart.length - 1;
      document
        .getElementById(`cart-row-${activeTab.cart[next].id}`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return next;
    });
  }, [activeTab]);

  const decrementSelectedRow = useCallback(() => {
    if (!activeTab) return;
    if (selectedRowIndex >= 0 && selectedRowIndex < activeTab.cart.length) {
      const item = activeTab.cart[selectedRowIndex];
      const step = getCartQuantityStep(item);
      store.updateQuantity(item.id, Math.max(0, (item.quantity ?? 1) - step));
    }
  }, [activeTab, selectedRowIndex, store]);

  const incrementSelectedRow = useCallback(() => {
    if (!activeTab) return;
    if (selectedRowIndex >= 0 && selectedRowIndex < activeTab.cart.length) {
      const item = activeTab.cart[selectedRowIndex];
      const step = getCartQuantityStep(item);
      store.updateQuantity(item.id, (item.quantity ?? 1) + step);
    }
  }, [activeTab, selectedRowIndex, store]);

  return {
    showHotelCheckout,
    setShowHotelCheckout,
    selectedHotelPetId,
    setSelectedHotelPetId,
    noteEditingId,
    setNoteEditingId,
    discountEditingId,
    setDiscountEditingId,
    selectedRowIndex,
    setSelectedRowIndex,
    navigateRowUp,
    navigateRowDown,
    decrementSelectedRow,
    incrementSelectedRow,
    handleAddItem,
    handleSelectSuggestedService,
    lastAddedItemId,
  };
}
