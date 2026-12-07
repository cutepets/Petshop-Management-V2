import type {
  CanonicalCatalogImport,
  CanonicalFulfillmentStatus,
  CanonicalLocation,
  CanonicalOrderImport,
  CanonicalOrderStatus,
  CanonicalPaymentStatus,
} from './sapo.types.js';

type SapoRecord = Record<string, any>;

const DEFAULT_UNIT = 'cai';

export class SapoToCanonicalMapper {
  static productToCatalog(product: SapoRecord): CanonicalCatalogImport {
    const productId = toExternalId(product['id']);
    const variants = Array.isArray(product['variants']) ? product['variants'] : [];
    const productName =
      toStringValue(product['name']) ||
      toStringValue(product['title']) ||
      `Sapo product ${productId}`;
    const imageUrl = pickImageUrl(product);

    const canonicalProduct = {
      externalId: productId,
      name: productName,
      slug: nullableString(product['alias'] ?? product['handle']),
      brand: nullableString(product['vendor'] ?? product['brand']),
      category: nullableString(product['product_type'] ?? product['category']),
      tags: parseTags(product['tags']),
      description: nullableString(
        product['content'] ?? product['body_html'] ?? product['description'],
      ),
      imageUrl,
      isActive: normalizeActive(product['status']),
      metadata: {
        source: 'sapo',
        rawStatus: product['status'] ?? null,
        productType: product['product_type'] ?? null,
      },
    };

    const canonicalVariants = variants.map((variant: SapoRecord) => {
      const variantId = toExternalId(variant['id']);
      const label = buildVariantLabel(variant);
      const variantName =
        variants.length === 1 && isDefaultVariantName(variant['name'])
          ? productName
          : label || toStringValue(variant['name']) || productName;

      return {
        externalId: variantId,
        externalProductId: toExternalId(variant['product_id'] ?? productId),
        name: variantName,
        variantLabel: label,
        sku: nullableString(variant['sku']),
        barcode: nullableString(variant['barcode']),
        price: toNumber(variant['price']),
        costPrice: nullableNumber(variant['cost_price'] ?? variant['cost']),
        unit: nullableString(variant['unit']) ?? DEFAULT_UNIT,
        isActive: normalizeActive(variant['status'] ?? product['status']),
        metadata: {
          source: 'sapo',
          inventoryManagement: variant['inventory_management'] ?? null,
          taxable: variant['taxable'] ?? null,
          taxCode: variant['tax_code'] ?? null,
          option1: variant['option1'] ?? null,
          option2: variant['option2'] ?? null,
          option3: variant['option3'] ?? null,
        },
      };
    });

    const inventoryPositions = canonicalVariants.flatMap((variant, index) => {
      const rawVariant = variants[index] ?? {};
      const inventories = Array.isArray(rawVariant['inventories']) ? rawVariant['inventories'] : [];

      return inventories.map((inventory: SapoRecord) => ({
        externalVariantId: variant.externalId,
        externalLocationId: toExternalId(inventory['location_id']),
        onHand: toNumber(
          inventory['on_hand'] ?? inventory['stock_on_hand'] ?? inventory['quantity'],
        ),
        available: toNumber(inventory['available']),
        committed: toNumber(inventory['committed']),
        incoming: toNumber(inventory['incoming']),
        metadata: {
          source: 'sapo',
          rawInventory: inventory,
        },
      }));
    });

    return {
      product: canonicalProduct,
      variants: canonicalVariants,
      inventoryPositions,
    };
  }

  static locationToCanonical(location: SapoRecord): CanonicalLocation {
    const externalId = toExternalId(location['id']);
    const name = toStringValue(location['name']) || `Sapo location ${externalId}`;

    return {
      externalId,
      code: nullableString(location['code']) ?? `SAPO-${externalId}`,
      name,
      address: nullableString(location['address1'] ?? location['address']),
      phone: nullableString(location['phone']),
      isActive: normalizeActive(location['active'] ?? location['status']),
      metadata: {
        source: 'sapo',
        city: location['city'] ?? null,
        province: location['province'] ?? null,
      },
    };
  }

  static orderToCommerce(order: SapoRecord): CanonicalOrderImport {
    const externalId = toExternalId(order['id']);
    const orderNumber = toStringValue(order['order_number'] ?? order['name']) || externalId;
    const customer = order['customer'] ?? {};
    const lines = Array.isArray(order['order_line_items'])
      ? order['order_line_items']
      : Array.isArray(order['line_items'])
        ? order['line_items']
        : [];
    const total = toNumber(order['total_price'] ?? order['total']);
    const paidAmount = toNumber(
      order['paid_amount'] ??
        order['total_paid'] ??
        (order['financial_status'] === 'paid' ? total : 0),
    );

    return {
      order: {
        externalId,
        externalLocationId: nullableString(order['location_id']),
        orderNumber,
        customerName: nullableString(customer['name'] ?? order['customer_name']) ?? 'Khach le Sapo',
        customerExternalId: nullableString(customer['id']),
        status: normalizeOrderStatus(order['status'], order['cancelled_at']),
        paymentStatus: normalizePaymentStatus(order['financial_status']),
        fulfillmentStatus: normalizeFulfillmentStatus(order['fulfillment_status']),
        subtotal: toNumber(order['subtotal_price'] ?? order['subtotal']),
        discount: toNumber(order['total_discounts'] ?? order['discount']),
        taxTotal: toNumber(order['total_tax']),
        shippingFee: toNumber(order['shipping_fee'] ?? order['total_shipping_price_set']),
        total,
        paidAmount,
        remainingAmount: Math.max(total - paidAmount, 0),
        notes: nullableString(order['note']),
        processedAt: nullableDate(
          order['processed_at'] ?? order['created_on'] ?? order['created_at'],
        ),
        metadata: {
          source: 'sapo',
          rawStatus: order['status'] ?? null,
          rawFinancialStatus: order['financial_status'] ?? null,
          rawFulfillmentStatus: order['fulfillment_status'] ?? null,
          locationId: order['location_id'] ?? null,
        },
      },
      lines: lines.map((line: SapoRecord) => {
        const quantity = toNumber(line['quantity']);
        const unitPrice = toNumber(line['price']);
        const discount = toNumber(line['total_discount'] ?? line['discount']);

        return {
          externalId: toExternalId(line['id']),
          externalProductId: nullableString(line['product_id']),
          externalVariantId: nullableString(line['variant_id']),
          sku: nullableString(line['sku']),
          description: nullableString(line['name'] ?? line['title']) ?? 'Sapo item',
          quantity,
          unitPrice,
          discount,
          vatRate: normalizeVatRate(line),
          subtotal: quantity * unitPrice - discount,
          metadata: {
            source: 'sapo',
            taxable: line['taxable'] ?? null,
          },
        };
      }),
    };
  }
}

function buildVariantLabel(variant: SapoRecord): string | null {
  const options = [variant['option1'], variant['option2'], variant['option3']]
    .map(nullableString)
    .filter((value): value is string => Boolean(value));

  if (options.length > 0) return options.join(' / ');

  const name = nullableString(variant['name']);
  return name && !isDefaultVariantName(name) ? name : null;
}

function isDefaultVariantName(value: unknown): boolean {
  const normalized = toStringValue(value).toLowerCase();
  return normalized === '' || normalized === 'default title' || normalized === 'default';
}

function pickImageUrl(product: SapoRecord): string | null {
  if (Array.isArray(product['images']) && product['images'][0]) {
    return nullableString(product['images'][0]['src'] ?? product['images'][0]['url']);
  }
  return nullableString(product['image']?.['src'] ?? product['image'] ?? product['image_url']);
}

function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(toStringValue).filter(Boolean);
  }

  return toStringValue(value)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function normalizeActive(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const normalized = toStringValue(value).toLowerCase();
  return !['inactive', 'disabled', 'deleted', 'false', 'archived'].includes(normalized);
}

function normalizePaymentStatus(value: unknown): CanonicalPaymentStatus {
  switch (toStringValue(value).toLowerCase()) {
    case 'paid':
      return 'PAID';
    case 'partially_paid':
    case 'partial':
      return 'PARTIALLY_PAID';
    case 'refunded':
      return 'REFUNDED';
    case 'voided':
    case 'cancelled':
      return 'VOIDED';
    default:
      return 'UNPAID';
  }
}

function normalizeFulfillmentStatus(value: unknown): CanonicalFulfillmentStatus {
  switch (toStringValue(value).toLowerCase()) {
    case 'fulfilled':
      return 'FULFILLED';
    case 'partial':
    case 'partially_fulfilled':
      return 'PARTIAL';
    case 'returned':
      return 'RETURNED';
    default:
      return 'UNFULFILLED';
  }
}

function normalizeOrderStatus(value: unknown, cancelledAt: unknown): CanonicalOrderStatus {
  if (cancelledAt) return 'CANCELLED';
  switch (toStringValue(value).toLowerCase()) {
    case 'closed':
    case 'completed':
      return 'COMPLETED';
    case 'cancelled':
    case 'canceled':
      return 'CANCELLED';
    case 'confirmed':
    case 'open':
      return 'CONFIRMED';
    default:
      return 'PENDING';
  }
}

function normalizeVatRate(line: SapoRecord): number {
  const rawRate = Array.isArray(line['tax_lines'])
    ? line['tax_lines'][0]?.['rate']
    : line['tax_rate'];
  const rate = toNumber(rawRate);
  return rate > 0 && rate < 1 ? rate * 100 : rate;
}

function nullableDate(value: unknown): Date | null {
  const text = nullableString(value);
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  return toNumber(value);
}

function nullableString(value: unknown): string | null {
  const text = toStringValue(value);
  return text === '' ? null : text;
}

function toExternalId(value: unknown): string {
  return toStringValue(value);
}

function toStringValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}
