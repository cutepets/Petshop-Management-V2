import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  resolveProductVariantLabels,
  type CartItem,
  type CustomerPricingProfile,
  type OrderTab,
  type PaymentEntry,
  type PaymentMethod,
} from '@petshop/shared';
import { getCartQuantityStep, roundCartQuantity } from '@/app/(dashboard)/_shared/cart/cart.utils';
import {
  applyCustomerPricingToCartItem,
  normalizeCustomerPricingProfile,
} from '@/app/(dashboard)/pos/utils/customer-pricing';
import {
  calculatePosLineTotal,
  clampPosOrderDiscount,
  clampPosUnitDiscount,
} from '@/app/(dashboard)/pos/utils/pos-cart-pricing';

type PosRoundingUnit = 100 | 1000;
export type PosTheme = 'light' | 'dark' | 'system';

// ─── Default tab factory ──────────────────────────────────────────────────────
const createNewTab = (id?: string, tabNumber?: number): OrderTab => ({
  id: id ?? `tab-${Date.now()}`,
  title: tabNumber != null ? `Đơn ${tabNumber}` : 'Đơn mới',
  customerId: undefined,
  customerName: 'Khách lẻ',
  customerPoints: 0,
  customerPricing: null,
  productSearch: '',
  cart: [],
  payments: [],
  manualDiscountTotal: 0,
  roundingDiscountTotal: 0,
  promotionDiscountTotal: 0,
  promotionPreview: null,
  promotionVoucherCode: '',
  discountTotal: 0,
  shippingFee: 0,
  notes: '',
  activePetIds: [],
});

const toFiniteNumber = (value: unknown, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};

const normalizeCustomerPoints = (value: unknown) => Math.max(0, Math.floor(toFiniteNumber(value)));

const calculateCartSubtotal = (cart: OrderTab['cart']) =>
  cart.reduce(
    (sum, item) => sum + calculatePosLineTotal(item.unitPrice, item.quantity, item.discountItem),
    0,
  );

const normalizeRoundingUnit = (value: unknown): PosRoundingUnit =>
  Number(value) === 1000 ? 1000 : 100;

const calculateBaseTotal = (tab: OrderTab) =>
  Math.max(0, calculateCartSubtotal(tab.cart) + Math.max(0, toFiniteNumber(tab.shippingFee)));

const calculateRoundingDiscount = (
  amount: number,
  roundingEnabled: boolean,
  roundingUnit: PosRoundingUnit,
) => {
  const safeAmount = Math.max(0, toFiniteNumber(amount));
  if (!roundingEnabled || safeAmount < roundingUnit) return 0;

  return safeAmount - Math.floor(safeAmount / roundingUnit) * roundingUnit;
};

const reconcileTabDiscounts = (
  tab: OrderTab,
  roundingEnabled: boolean,
  roundingUnit: PosRoundingUnit,
): OrderTab => {
  const baseTotal = calculateBaseTotal(tab);
  const manualSeed = toFiniteNumber(tab.manualDiscountTotal ?? tab.discountTotal);
  const manualDiscountTotal = Math.min(baseTotal, Math.max(0, manualSeed));
  const promotionDiscountTotal = Math.min(
    Math.max(0, baseTotal - manualDiscountTotal),
    Math.max(0, toFiniteNumber(tab.promotionDiscountTotal)),
  );
  const payableBeforeRounding = Math.max(
    0,
    baseTotal - manualDiscountTotal - promotionDiscountTotal,
  );
  const roundingDiscountTotal = Math.min(
    payableBeforeRounding,
    calculateRoundingDiscount(payableBeforeRounding, roundingEnabled, roundingUnit),
  );

  return {
    ...tab,
    shippingFee: Math.max(0, toFiniteNumber(tab.shippingFee)),
    manualDiscountTotal,
    promotionDiscountTotal,
    roundingDiscountTotal,
    discountTotal: Math.min(
      baseTotal,
      manualDiscountTotal + promotionDiscountTotal + roundingDiscountTotal,
    ),
  };
};

const calculateCartTotal = (tab: OrderTab) =>
  calculateCartSubtotal(tab.cart) -
  toFiniteNumber(tab.discountTotal) +
  toFiniteNumber(tab.shippingFee);

const repriceCartByCustomer = (
  cart: OrderTab['cart'],
  customerPricing?: CustomerPricingProfile | null,
) => cart.map((item) => applyCustomerPricingToCartItem(item, customerPricing));

const normalizeUnitKey = (value?: string | null) =>
  `${value ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const parseCartConversionRate = (raw?: string | null) => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const rate = Number(parsed?.rate ?? parsed?.conversionRate ?? parsed?.mainQty);
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
};

const isCartConversionVariant = (variant: any) =>
  parseCartConversionRate(variant?.conversions) !== null;

const getVariantGroupKey = (productName: string | undefined, variant: any) => {
  const { variantLabel } = resolveProductVariantLabels(productName, variant);
  const normalizedVariant = normalizeUnitKey(variantLabel);
  const normalizedProduct = normalizeUnitKey(productName);
  return normalizedVariant && normalizedVariant !== normalizedProduct
    ? normalizedVariant
    : '__base__';
};

const findMatchingTrueVariant = (item: CartItem, conversionVariant?: any) => {
  if (!conversionVariant || !Array.isArray(item.variants)) return null;

  const productName = item.description;
  const conversionGroup = getVariantGroupKey(productName, conversionVariant);
  const trueVariants = item.variants.filter((variant: any) => !isCartConversionVariant(variant));
  if (trueVariants.length === 1) return trueVariants[0];

  return (
    trueVariants.find(
      (variant: any) => getVariantGroupKey(productName, variant) === conversionGroup,
    ) ?? null
  );
};

const resolveBaseSnapshotForVariant = (item: CartItem, selectedVariant?: any) => {
  const matchingTrueVariant = isCartConversionVariant(selectedVariant)
    ? findMatchingTrueVariant(item, selectedVariant)
    : selectedVariant && !isCartConversionVariant(selectedVariant)
      ? selectedVariant
      : null;
  const selectedUnit = normalizeUnitKey(selectedVariant?.unitLabel ?? selectedVariant?.unit);
  const currentBaseUnit = normalizeUnitKey(item.baseUnit);
  const safeExistingBaseUnit =
    item.baseUnit && (!selectedUnit || currentBaseUnit !== selectedUnit)
      ? item.baseUnit
      : undefined;

  return {
    baseSku: matchingTrueVariant?.sku ?? item.baseSku ?? item.sku,
    baseUnitPrice:
      matchingTrueVariant?.sellingPrice ??
      matchingTrueVariant?.price ??
      item.baseUnitPrice ??
      item.unitPrice,
    baseUnit:
      matchingTrueVariant?.unit ?? safeExistingBaseUnit ?? item.baseUnit ?? item.unit ?? 'cái',
    basePriceBookPrices:
      matchingTrueVariant?.priceBookPrices ?? item.basePriceBookPrices ?? item.priceBookPrices,
  };
};

const compactVariantForPersist = (variant: any): any => {
  if (!variant || typeof variant !== 'object') return variant;

  const compact: any = {
    id: variant.id,
    sku: variant.sku,
    unit: variant.unit,
    conversions: variant.conversions,
    price: variant.price,
    sellingPrice: variant.sellingPrice,
    stock: variant.stock,
    availableStock: variant.availableStock,
    trading: variant.trading,
    reserved: variant.reserved,
    variantLabel: variant.variantLabel,
    unitLabel: variant.unitLabel,
    name: variant.name,
    priceBookPrices: variant.priceBookPrices,
  };

  if (Array.isArray(variant.children) && variant.children.length > 0) {
    compact.children = variant.children.map(compactVariantForPersist);
  }

  return compact;
};

const compactCartItemForPersist = (item: CartItem): CartItem => {
  const compactItem: CartItem = {
    id: item.id,
    orderItemId: item.orderItemId,
    productId: item.productId,
    productVariantId: item.productVariantId,
    serviceId: item.serviceId,
    serviceVariantId: item.serviceVariantId,
    description: item.description,
    sku: item.sku,
    barcode: item.barcode,
    weightBandLabel: item.weightBandLabel,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountItem: item.discountItem,
    vatRate: item.vatRate,
    petId: item.petId,
    petName: item.petName,
    type: item.type,
    serviceType: item.serviceType,
    unit: item.unit,
    baseUnit: item.baseUnit,
    baseUnitPrice: item.baseUnitPrice,
    priceBookPrices: item.priceBookPrices,
    basePriceBookPrices: item.basePriceBookPrices,
    baseSku: item.baseSku,
    variantName: item.variantName,
    variantLabel: item.variantLabel,
    unitLabel: item.unitLabel,
    variants: Array.isArray(item.variants)
      ? item.variants.map(compactVariantForPersist)
      : undefined,
    itemNotes: item.itemNotes,
    isTempItem: item.isTempItem ?? (item as any).isTemp,
    isPromotionGift: item.isPromotionGift,
    promotionRedemptionId: item.promotionRedemptionId,
    promotionSnapshot: item.promotionSnapshot,
    stock: item.stock,
    availableStock: item.availableStock,
    trading: item.trading,
    reserved: item.reserved,
    branchStocks: item.branchStocks,
  };

  Object.assign(compactItem as any, {
    comboId: (item as any).comboId,
    comboVersionId: (item as any).comboVersionId,
    entryType: (item as any).entryType,
    components: (item as any).components,
  });

  if (item.groomingDetails) {
    const { pricingSnapshot: _pricingSnapshot, ...groomingDetails } = item.groomingDetails;
    compactItem.groomingDetails = groomingDetails;
  }

  if (item.hotelDetails) {
    const { pricingPreview: _pricingPreview, ...hotelDetails } = item.hotelDetails;
    compactItem.hotelDetails = hotelDetails;
  }

  return compactItem;
};

const compactTabForPersist = (tab: OrderTab): OrderTab => ({
  ...tab,
  cart: tab.cart.map(compactCartItemForPersist),
});

const isStorageQuotaExceeded = (error: unknown) =>
  typeof DOMException !== 'undefined' &&
  error instanceof DOMException &&
  (error.name === 'QuotaExceededError' ||
    error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error.code === 22 ||
    error.code === 1014);

const posStorage = createJSONStorage<Partial<PosStore>>(() => ({
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch (error) {
      if (!isStorageQuotaExceeded(error)) throw error;

      localStorage.removeItem(name);
      localStorage.setItem(name, value);
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
}));

// ─── Store Interface ──────────────────────────────────────────────────────────
interface PosStore {
  // ── Multi-tab state ──────────────────────────────────────────
  tabs: OrderTab[];
  activeTabId: string;
  tabCounter: number;
  // ── UI Settings ──────────────────────────────────────────────
  outOfStockHidden: boolean;
  setOutOfStockHidden: (hidden: boolean) => void;
  isMultiSelect: boolean;
  setIsMultiSelect: (val: boolean) => void;

  posTheme: PosTheme;
  setPosTheme: (val: PosTheme) => void;

  autoFocusSearch: boolean;
  setAutoFocusSearch: (val: boolean) => void;
  barcodeMode: boolean;
  setBarcodeMode: (val: boolean) => void;
  soundEnabled: boolean;
  setSoundEnabled: (val: boolean) => void;
  zoomLevel: number;
  setZoomLevel: (val: number) => void;
  defaultPayment: string;
  setDefaultPayment: (val: string) => void;
  roundingEnabled: boolean;
  setRoundingEnabled: (val: boolean) => void;
  roundingUnit: PosRoundingUnit;
  setRoundingUnit: (val: PosRoundingUnit) => void;

  // ── Print Settings ───────────────────────────────────────────
  printerIp: string;
  setPrinterIp: (ip: string) => void;
  paperSize: string;
  setPaperSize: (size: string) => void;
  autoPrint: boolean;
  setAutoPrint: (val: boolean) => void;
  autoPrintQR: boolean;
  setAutoPrintQR: (val: boolean) => void;

  receiptData: any | null;
  setReceiptData: (data: any | null) => void;

  // ── Tab Actions ──────────────────────────────────────────────
  addTab: () => void;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  renameTab: (id: string, title: string) => void;

  // ── Cart Actions (on active tab) ─────────────────────────────
  addItem: (
    item: Omit<CartItem, 'quantity' | 'discountItem' | 'vatRate' | 'unit'> & {
      quantity?: number;
      discountItem?: number;
      vatRate?: number;
      unit?: string;
    },
  ) => void;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, qty: number) => void;
  updateItemPrice: (itemId: string, price: number) => void;
  updateDiscountItem: (itemId: string, discount: number) => void;
  updateItemNotes: (itemId: string, notes: string) => void;
  updateItemDescription: (itemId: string, description: string) => void;
  updateItemUnit: (itemId: string, unit: string) => void;
  updateItemVariant: (itemId: string, variantId: string) => void;
  clearCart: () => void;
  updateHotelDetails: (
    itemId: string,
    patch: Partial<NonNullable<CartItem['hotelDetails']>>,
  ) => void;

  // ── Customer Actions ─────────────────────────────────────────
  setCustomer: (
    id: string | undefined,
    name: string,
    pricing?: CustomerPricingProfile | null,
  ) => void;
  setCustomerPricing: (pricing?: CustomerPricingProfile | null) => void;
  setCustomerPoints: (points: number) => void;
  togglePet: (petId: string) => void;
  setActivePets: (petIds: string[]) => void;

  // ── Payment Actions ──────────────────────────────────────────
  addPayment: (method: PaymentMethod, amount: number, extra?: Partial<PaymentEntry>) => void;
  removePayment: (index: number) => void;
  updatePaymentAmount: (index: number, amount: number) => void;
  setSinglePayment: (method: PaymentMethod, amount: number, extra?: Partial<PaymentEntry>) => void;
  clearPayments: () => void;

  // ── Order-level Actions ──────────────────────────────────────
  setDiscount: (discount: number) => void;
  setPromotionPreview: (preview: any | null) => void;
  setPromotionVoucherCode: (code: string) => void;
  setShippingFee: (fee: number) => void;
  setNotes: (notes: string) => void;
  setSearch: (search: string) => void;

  // ── Existing Order (resume payment) ──────────────────────────
  attachLinkedOrder: (data: {
    orderId: string;
    orderNumber: string;
    paymentStatus?: string;
    amountPaid?: number;
    branchId?: string;
  }) => void;

  // ── Branch ───────────────────────────────────────────────────
  setBranch: (branchId: string | undefined) => void;

  // ── Complete reset ───────────────────────────────────────────
  resetActiveTab: () => void;
  resetAll: () => void;
}

// ─── Helper: update active tab ────────────────────────────────────────────────
function updateActiveTab(
  state: Pick<PosStore, 'tabs' | 'activeTabId' | 'roundingEnabled' | 'roundingUnit'>,
  updater: (tab: OrderTab) => Partial<OrderTab>,
) {
  return {
    tabs: state.tabs.map((tab) =>
      tab.id === state.activeTabId
        ? reconcileTabDiscounts(
            { ...tab, ...updater(tab) },
            state.roundingEnabled,
            state.roundingUnit,
          )
        : tab,
    ),
  };
}

// ─── Store ────────────────────────────────────────────────────────────────────
export const usePosStore = create<PosStore>()(
  persist(
    (set, get) => {
      const firstTab = createNewTab('tab-1', 1);

      return {
        tabs: [firstTab],
        activeTabId: firstTab.id,
        tabCounter: 1,
        outOfStockHidden: true,
        setOutOfStockHidden: (hidden) => set({ outOfStockHidden: hidden }),
        isMultiSelect: false,
        setIsMultiSelect: (val) => set({ isMultiSelect: val }),

        posTheme: 'light',
        setPosTheme: (val) => set({ posTheme: val }),

        autoFocusSearch: true,
        setAutoFocusSearch: (val) => set({ autoFocusSearch: val }),
        barcodeMode: true,
        setBarcodeMode: (val) => set({ barcodeMode: val }),
        soundEnabled: true,
        setSoundEnabled: (val) => set({ soundEnabled: val }),
        zoomLevel: 100,
        setZoomLevel: (val) => set({ zoomLevel: val }),
        defaultPayment: '',
        setDefaultPayment: (val) => set({ defaultPayment: val }),
        roundingEnabled: false,
        setRoundingEnabled: (val) =>
          set((state) => ({
            roundingEnabled: val,
            tabs: state.tabs.map((tab) => reconcileTabDiscounts(tab, val, state.roundingUnit)),
          })),
        roundingUnit: 100,
        setRoundingUnit: (val) => {
          const nextUnit = normalizeRoundingUnit(val);
          set((state) => ({
            roundingUnit: nextUnit,
            tabs: state.tabs.map((tab) =>
              reconcileTabDiscounts(tab, state.roundingEnabled, nextUnit),
            ),
          }));
        },

        printerIp: '',
        setPrinterIp: (ip) => set({ printerIp: ip }),
        paperSize: 'K80',
        setPaperSize: (size) => set({ paperSize: size }),
        autoPrint: true,
        setAutoPrint: (val) => set({ autoPrint: val }),
        autoPrintQR: true,
        setAutoPrintQR: (val) => set({ autoPrintQR: val }),

        receiptData: null,
        setReceiptData: (data) => set({ receiptData: data }),

        // ── Tab Actions ──────────────────────────────────────────
        addTab: () => {
          set((s) => {
            const nextCounter = (s.tabCounter ?? 1) + 1;
            const newTab = createNewTab(undefined, nextCounter);
            return {
              tabs: [...s.tabs, newTab],
              activeTabId: newTab.id,
              tabCounter: nextCounter,
            };
          });
        },

        closeTab: (id) => {
          set((s) => {
            const remaining = s.tabs.filter((t) => t.id !== id);
            if (remaining.length === 0) {
              // Tất cả đơn đã đóng → reset counter về 1
              const fresh = createNewTab('tab-1', 1);
              return { tabs: [fresh], activeTabId: fresh.id, tabCounter: 1 };
            }
            const newActiveId = s.activeTabId === id ? remaining[0].id : s.activeTabId;
            return { tabs: remaining, activeTabId: newActiveId };
          });
        },

        setActiveTab: (id) => set({ activeTabId: id }),

        renameTab: (id, title) =>
          set((s) => ({
            tabs: s.tabs.map((t) => (t.id === id ? { ...t, title } : t)),
          })),

        // ── Cart Actions ─────────────────────────────────────────
        addItem: (rawItem) => {
          set((s) =>
            updateActiveTab(s, (tab) => {
              const item: CartItem = applyCustomerPricingToCartItem(
                {
                  ...rawItem,
                  quantity: rawItem.quantity ?? 1,
                  discountItem: rawItem.discountItem ?? 0,
                  vatRate: rawItem.vatRate ?? 0,
                  unit: rawItem.unit ?? 'cái',
                } as CartItem,
                tab.customerPricing,
              );

              // Check if item already in cart (same id + type)
              const existIdx = tab.cart.findIndex((c) => c.id === item.id && c.type === item.type);
              if (existIdx >= 0) {
                const updated = [...tab.cart];
                updated[existIdx] = {
                  ...updated[existIdx],
                  quantity: updated[existIdx].quantity + item.quantity,
                };
                return { cart: updated };
              }
              return { cart: [...tab.cart, item] };
            }),
          );
        },

        removeItem: (itemId) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.filter((c) => c.id !== itemId),
            })),
          ),

        updateQuantity: (itemId, qty) =>
          set((state) =>
            updateActiveTab(state, (tab) => ({
              cart: tab.cart.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      quantity: roundCartQuantity(
                        Math.max(getCartQuantityStep(i), qty),
                        getCartQuantityStep(i),
                      ),
                    }
                  : i,
              ),
            })),
          ),

        updateItemPrice: (itemId, price) =>
          set((state) =>
            updateActiveTab(state, (tab) => ({
              cart: tab.cart.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      unitPrice: Math.max(0, price),
                      discountItem: clampPosUnitDiscount(i.discountItem, price),
                    }
                  : i,
              ),
            })),
          ),

        updateDiscountItem: (itemId, discount) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((c) =>
                c.id === itemId
                  ? { ...c, discountItem: clampPosUnitDiscount(discount, c.unitPrice) }
                  : c,
              ),
            })),
          ),

        updateItemNotes: (itemId, notes) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((c) => (c.id === itemId ? { ...c, itemNotes: notes } : c)),
            })),
          ),

        updateItemDescription: (itemId, description) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((c) => (c.id === itemId ? { ...c, description } : c)),
            })),
          ),

        updateItemUnit: (itemId, unit) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((c) =>
                c.id === itemId ? { ...c, unit, baseUnit: c.baseUnit ?? unit } : c,
              ),
            })),
          ),

        updateItemVariant: (itemId, variantId) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((c) => {
                if (c.id === itemId) {
                  if (variantId === 'base') {
                    const { baseSku, baseUnitPrice, baseUnit, basePriceBookPrices } =
                      resolveBaseSnapshotForVariant(c);
                    // Reset to base product
                    return applyCustomerPricingToCartItem(
                      {
                        ...c,
                        productVariantId: undefined,
                        variantName: undefined,
                        variantLabel: undefined,
                        unitLabel: undefined,
                        sku: baseSku,
                        unit: baseUnit,
                        unitPrice: baseUnitPrice,
                        priceBookPrices: basePriceBookPrices,
                        basePriceBookPrices,
                        baseSku,
                        baseUnitPrice,
                        baseUnit,
                      },
                      tab.customerPricing,
                    );
                  }

                  if (c.variants) {
                    let variant: any = c.variants.find((v: any) => v.id === variantId);
                    if (!variant) {
                      for (const v of c.variants ?? []) {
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
                      const { baseSku, baseUnitPrice, baseUnit, basePriceBookPrices } =
                        resolveBaseSnapshotForVariant(c, variant);
                      const productName = c.description ?? '';
                      const normalizedProductName = `${productName}`.trim().toLowerCase();
                      const resolvedLabels = resolveProductVariantLabels(productName, variant);
                      const variantLabel =
                        resolvedLabels.variantLabel &&
                        resolvedLabels.variantLabel.trim().toLowerCase() !== normalizedProductName
                          ? resolvedLabels.variantLabel
                          : undefined;
                      const unitLabel = resolvedLabels.unitLabel ?? undefined;
                      const variantName =
                        [variantLabel, unitLabel].filter(Boolean).join(' • ') || undefined;

                      return applyCustomerPricingToCartItem(
                        {
                          ...c,
                          productVariantId: variant.id,
                          variantName,
                          variantLabel,
                          unitLabel,
                          sku: variant.sku ?? baseSku,
                          unit: unitLabel ?? variant.unit ?? baseUnit,
                          unitPrice: variant.sellingPrice ?? variant.price ?? baseUnitPrice,
                          priceBookPrices: variant.priceBookPrices ?? c.priceBookPrices,
                          basePriceBookPrices,
                          stock: variant.stock ?? c.stock,
                          availableStock: variant.availableStock ?? c.availableStock,
                          trading: variant.trading ?? c.trading,
                          reserved: variant.reserved ?? c.reserved,
                          branchStocks: variant.branchStocks ?? c.branchStocks,
                          baseSku,
                          baseUnitPrice,
                          baseUnit,
                        },
                        tab.customerPricing,
                      );
                    }
                  }
                }
                return c;
              }),
            })),
          ),

        clearCart: () =>
          set((s) =>
            updateActiveTab(s, () => ({
              cart: [],
              payments: [],
              manualDiscountTotal: 0,
              roundingDiscountTotal: 0,
              discountTotal: 0,
              shippingFee: 0,
              notes: '',
            })),
          ),

        updateHotelDetails: (itemId, patch) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              cart: tab.cart.map((item) =>
                item.id === itemId && item.hotelDetails
                  ? {
                      ...item,
                      hotelDetails: {
                        ...item.hotelDetails,
                        ...patch,
                      },
                    }
                  : item,
              ),
            })),
          ),

        setCustomer: (id, name, pricing) =>
          set((s) =>
            updateActiveTab(s, (tab) => {
              const customerPricing =
                pricing === undefined
                  ? (tab.customerPricing ?? null)
                  : normalizeCustomerPricingProfile(pricing);
              const isSameCustomer = tab.customerId === id;

              return {
                customerId: id,
                customerName: name,
                customerPricing,
                activePetIds: isSameCustomer ? tab.activePetIds : [],
                cart: repriceCartByCustomer(tab.cart, customerPricing),
              };
            }),
          ),

        setCustomerPricing: (pricing) =>
          set((s) =>
            updateActiveTab(s, (tab) => {
              const customerPricing = normalizeCustomerPricingProfile(pricing);
              return {
                customerPricing,
                cart: repriceCartByCustomer(tab.cart, customerPricing),
              };
            }),
          ),

        setCustomerPoints: (points) =>
          set((s) =>
            updateActiveTab(s, () => ({
              customerPoints: normalizeCustomerPoints(points),
            })),
          ),

        togglePet: (petId) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              activePetIds: tab.activePetIds.includes(petId)
                ? tab.activePetIds.filter((p) => p !== petId)
                : [...tab.activePetIds, petId],
            })),
          ),

        setActivePets: (petIds) => set((s) => updateActiveTab(s, () => ({ activePetIds: petIds }))),

        // ── Payments ─────────────────────────────────────────────
        addPayment: (method, amount, extra) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              payments: [...tab.payments, { method, amount, ...extra }],
            })),
          ),

        removePayment: (index) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              payments: tab.payments.filter((_, i) => i !== index),
            })),
          ),

        updatePaymentAmount: (index, amount) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              payments: tab.payments.map((p, i) => (i === index ? { ...p, amount } : p)),
            })),
          ),

        setSinglePayment: (method, amount, extra) =>
          set((s) =>
            updateActiveTab(s, () => ({
              payments: [{ method, amount, ...extra }],
            })),
          ),

        clearPayments: () => set((s) => updateActiveTab(s, () => ({ payments: [] }))),

        // ── Order-level ──────────────────────────────────────────
        setDiscount: (discount) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              manualDiscountTotal: clampPosOrderDiscount(
                discount,
                calculateCartSubtotal(tab.cart),
                tab.shippingFee,
              ),
            })),
          ),

        setPromotionPreview: (preview) =>
          set((s) =>
            updateActiveTab(s, () => ({
              promotionPreview: preview,
              promotionDiscountTotal: Number(preview?.promotionDiscount ?? 0) || 0,
            })),
          ),

        setPromotionVoucherCode: (code) =>
          set((s) => updateActiveTab(s, () => ({ promotionVoucherCode: code }))),

        setShippingFee: (fee) => set((s) => updateActiveTab(s, () => ({ shippingFee: fee }))),

        setNotes: (notes) => set((s) => updateActiveTab(s, () => ({ notes }))),

        setSearch: (search) => set((s) => updateActiveTab(s, () => ({ productSearch: search }))),

        // ── Load existing order ──────────────────────────────────
        // ── Branch ───────────────────────────────────────────────
        attachLinkedOrder: (data) =>
          set((s) =>
            updateActiveTab(s, () => ({
              title: `#${data.orderNumber}`,
              linkedOrderId: data.orderId,
              linkedOrderNumber: data.orderNumber,
              linkedPaymentStatus: data.paymentStatus,
              linkedAmountPaid: toFiniteNumber(data.amountPaid),
              branchId: data.branchId,
            })),
          ),

        setBranch: (branchId) =>
          set((s) =>
            updateActiveTab(s, (tab) => ({
              branchId,
            })),
          ),

        // ── Reset ────────────────────────────────────────────────
        resetActiveTab: () =>
          set((s) => {
            // Nếu chỉ còn 1 tab → reset số về 1 (tránh số phình to)
            const isOnlyTab = s.tabs.length === 1;
            const nextCounter = isOnlyTab ? 1 : (s.tabCounter ?? 1) + 1;
            const fresh = createNewTab(s.activeTabId, nextCounter);
            return {
              tabs: s.tabs.map((t) => (t.id === s.activeTabId ? fresh : t)),
              tabCounter: nextCounter,
            };
          }),

        resetAll: () => {
          const fresh = createNewTab('tab-1', 1);
          set({ tabs: [fresh], activeTabId: fresh.id, tabCounter: 1 });
        },
      };
    },
    {
      name: 'pos-v3-storage',
      storage: posStorage,
      partialize: (state) => {
        const draftTabs = state.tabs.filter((t) => !t.linkedOrderId);
        const persistTabs = (
          draftTabs.length > 0 ? draftTabs : [createNewTab(`tab-${Date.now()}`)]
        ).map(compactTabForPersist);
        const persistActiveTabId = persistTabs.find((t) => t.id === state.activeTabId)
          ? state.activeTabId
          : persistTabs[0].id;

        return {
          tabs: persistTabs,
          activeTabId: persistActiveTabId,
          tabCounter: state.tabCounter,
          outOfStockHidden: state.outOfStockHidden,
          autoFocusSearch: state.autoFocusSearch,
          barcodeMode: state.barcodeMode,
          soundEnabled: state.soundEnabled,
          zoomLevel: state.zoomLevel,
          defaultPayment: state.defaultPayment,
          roundingEnabled: state.roundingEnabled,
          roundingUnit: state.roundingUnit,
          printerIp: state.printerIp,
          paperSize: state.paperSize,
          autoPrint: state.autoPrint,
          autoPrintQR: state.autoPrintQR,
          posTheme: state.posTheme,
        };
      },
      merge: (persistedState, currentState) => {
        const mergedState = {
          ...currentState,
          ...(persistedState as Partial<PosStore>),
        } as PosStore;
        const roundingUnit = normalizeRoundingUnit(mergedState.roundingUnit);
        const roundingEnabled = Boolean(mergedState.roundingEnabled);
        const tabs =
          mergedState.tabs?.map((tab) =>
            reconcileTabDiscounts(compactTabForPersist(tab), roundingEnabled, roundingUnit),
          ) ?? currentState.tabs;

        // Tính lại tabCounter từ tên tab hiện có để tránh trùng số sau reload
        const maxTabNumber = tabs.reduce((max, tab) => {
          const match = tab.title?.match(/^Đơn (\d+)$/);
          return match ? Math.max(max, parseInt(match[1], 10)) : max;
        }, mergedState.tabCounter ?? 1);

        return {
          ...mergedState,
          tabs,
          roundingEnabled,
          roundingUnit,
          tabCounter: maxTabNumber,
        };
      },
    },
  ),
);

// ─── Selectors (computed values) ──────────────────────────────────────────────

export const useActiveTab = () =>
  usePosStore((s) => s.tabs.find((t) => t.id === s.activeTabId) ?? s.tabs[0]);

export const useCartSubtotal = () =>
  usePosStore((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTabId);
    if (!tab) return 0;
    return calculateCartSubtotal(tab.cart);
  });

export const useCartTotal = () =>
  usePosStore((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTabId);
    if (!tab) return 0;
    return calculateCartTotal(tab);
  });

export const useTotalPaid = () =>
  usePosStore((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTabId);
    if (!tab) return 0;
    return tab.payments.reduce((sum, p) => sum + toFiniteNumber(p.amount), 0);
  });

export const useCartItemCount = () =>
  usePosStore((s) => {
    const tab = s.tabs.find((t) => t.id === s.activeTabId);
    if (!tab) return 0;
    return tab.cart.reduce((sum, item) => sum + Math.max(0, toFiniteNumber(item.quantity)), 0);
  });
