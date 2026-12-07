export type SapoProvider = 'SAPO';

export type CanonicalPaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED' | 'VOIDED';
export type CanonicalFulfillmentStatus = 'UNFULFILLED' | 'PARTIAL' | 'FULFILLED' | 'RETURNED';
export type CanonicalOrderStatus = 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

export interface CanonicalProduct {
  externalId: string;
  name: string;
  slug: string | null;
  brand: string | null;
  category: string | null;
  tags: string[];
  description: string | null;
  imageUrl: string | null;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

export interface CanonicalVariant {
  externalId: string;
  externalProductId: string;
  name: string;
  variantLabel: string | null;
  sku: string | null;
  barcode: string | null;
  price: number;
  costPrice: number | null;
  unit: string;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

export interface CanonicalInventoryPosition {
  externalVariantId: string;
  externalLocationId: string;
  onHand: number;
  available: number;
  committed: number;
  incoming: number;
  metadata: Record<string, unknown>;
}

export interface CanonicalCatalogImport {
  product: CanonicalProduct;
  variants: CanonicalVariant[];
  inventoryPositions: CanonicalInventoryPosition[];
}

export interface CanonicalLocation {
  externalId: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

export interface CanonicalOrder {
  externalId: string;
  externalLocationId: string | null;
  orderNumber: string;
  customerName: string;
  customerExternalId: string | null;
  status: CanonicalOrderStatus;
  paymentStatus: CanonicalPaymentStatus;
  fulfillmentStatus: CanonicalFulfillmentStatus;
  subtotal: number;
  discount: number;
  taxTotal: number;
  shippingFee: number;
  total: number;
  paidAmount: number;
  remainingAmount: number;
  notes: string | null;
  processedAt: Date | null;
  metadata: Record<string, unknown>;
}

export interface CanonicalOrderLine {
  externalId: string;
  externalProductId: string | null;
  externalVariantId: string | null;
  sku: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  vatRate: number;
  subtotal: number;
  metadata: Record<string, unknown>;
}

export interface CanonicalOrderImport {
  order: CanonicalOrder;
  lines: CanonicalOrderLine[];
}
