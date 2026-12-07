import type { PaymentMethod, PaymentEntry } from './order.types';

export type PriceBookPriceMap = Record<string, number>;

export interface CustomerPricingProfile {
  groupId?: string;
  groupName?: string;
  groupColor?: string;
  priceBookId?: string;
  priceBookName?: string;
  discountRate?: number;
}

// POS-specific types (frontend only, not stored in DB directly)
export interface CartItem {
  id: string;
  orderItemId?: string;
  hotelStayId?: string;
  productId?: string;
  productVariantId?: string;
  comboId?: string;
  comboVersionId?: string;
  serviceId?: string;
  serviceVariantId?: string;
  description: string;
  sku?: string;
  barcode?: string;
  weightBandLabel?: string;
  quantity: number;
  unitPrice: number;
  discountItem: number;
  vatRate: number;
  petId?: string;
  petName?: string;
  petImage?: string;
  type: 'product' | 'combo' | 'service' | 'hotel' | 'grooming';
  serviceType?: string;
  unit: string;
  baseUnit?: string;
  baseUnitPrice?: number;
  priceBookPrices?: PriceBookPriceMap | null;
  basePriceBookPrices?: PriceBookPriceMap | null;
  baseSku?: string;
  image?: string;
  variantName?: string;
  variantLabel?: string;
  unitLabel?: string;
  variants?: any[];
  groomingDetails?: {
    petId: string;
    performerId?: string;
    startTime?: string;
    scheduledDate?: string;
    notes?: string;
    serviceItems?: string;
    packageCode?: string;
    serviceRole?: 'MAIN' | 'EXTRA';
    pricingRuleId?: string;
    durationMinutes?: number | null;
    weightAtBooking?: number;
    weightBandId?: string;
    weightBandLabel?: string;
    pricingPrice?: number;
    pricingSnapshot?: any;
  };
  hotelDetails?: {
    petId: string;
    checkIn: string;
    checkOut: string;
    stayId?: string;
    serviceRole?: 'MAIN' | 'EXTRA';
    lineType: 'REGULAR' | 'HOLIDAY';
    weightBandId?: string | null;
    weightBandLabel?: string | null;
    tableName?: string;
    bookingGroupKey?: string;
    chargeLineIndex?: number;
    chargeLineLabel?: string;
    chargeDayType?: 'REGULAR' | 'HOLIDAY';
    chargeQuantityDays?: number;
    chargeUnitPrice?: number;
    chargeSubtotal?: number;
    chargeWeightBandId?: string | null;
    chargeWeightBandLabel?: string | null;
    depositAmount?: number;
    slotIndex?: number | null;
    estimatedCheckOut?: string;
    accessories?: string;
    notes?: string;
    checkInNow?: boolean;
    pricingPreview?: any;
    pricingSnapshot?: any;
  };
  itemNotes?: string;
  isTempItem?: boolean;
  isPromotionGift?: boolean;
  promotionRedemptionId?: string;
  promotionSnapshot?: any;
  stock?: number;
  availableStock?: number;
  trading?: number;
  reserved?: number;
  branchStocks?: any[];
  components?: any[];
  comboAvailability?: any;
}

export interface OrderTab {
  id: string;
  title: string;
  customerId?: string;
  customerName: string;
  customerPoints?: number;
  customerPricing?: CustomerPricingProfile | null;
  productSearch: string;
  cart: CartItem[];
  payments: PaymentEntry[];
  manualDiscountTotal?: number;
  roundingDiscountTotal?: number;
  promotionDiscountTotal?: number;
  promotionPreview?: any | null;
  promotionVoucherCode?: string;
  discountTotal: number;
  shippingFee: number;
  notes: string;
  activePetIds: string[];
  linkedOrderId?: string;
  linkedOrderNumber?: string;
  linkedPaymentStatus?: string;
  linkedAmountPaid?: number;
  branchId?: string;
}
