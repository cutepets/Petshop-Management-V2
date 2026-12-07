import { SapoToCanonicalMapper } from './sapo.mapper.js';

describe('SapoToCanonicalMapper', () => {
  it('maps a single-variant Sapo product to canonical product, variant, and inventory positions', () => {
    const canonical = SapoToCanonicalMapper.productToCatalog({
      id: 1001,
      name: 'Pate ca ngu',
      alias: 'pate-ca-ngu',
      vendor: 'Royal',
      product_type: 'food',
      tags: 'cat, wet-food',
      status: 'active',
      content: 'Mo ta san pham',
      images: [{ src: 'https://cdn.example/pate.jpg' }],
      variants: [
        {
          id: 2001,
          product_id: 1001,
          name: 'Default Title',
          sku: 'SKU-001',
          barcode: '8930001',
          price: 25000,
          cost_price: 18000,
          taxable: true,
          tax_code: 'VAT8',
          inventory_management: 'sapo',
          inventories: [
            {
              location_id: 54943,
              on_hand: 12,
              available: 10,
              committed: 2,
              incoming: 3,
            },
          ],
        },
      ],
    });

    expect(canonical.product).toEqual({
      externalId: '1001',
      name: 'Pate ca ngu',
      slug: 'pate-ca-ngu',
      brand: 'Royal',
      category: 'food',
      tags: ['cat', 'wet-food'],
      description: 'Mo ta san pham',
      imageUrl: 'https://cdn.example/pate.jpg',
      isActive: true,
      metadata: expect.objectContaining({ source: 'sapo' }),
    });
    expect(canonical.variants).toEqual([
      expect.objectContaining({
        externalId: '2001',
        externalProductId: '1001',
        name: 'Pate ca ngu',
        sku: 'SKU-001',
        barcode: '8930001',
        price: 25000,
        costPrice: 18000,
        unit: 'cai',
      }),
    ]);
    expect(canonical.inventoryPositions).toEqual([
      {
        externalVariantId: '2001',
        externalLocationId: '54943',
        onHand: 12,
        available: 10,
        committed: 2,
        incoming: 3,
        metadata: expect.objectContaining({ source: 'sapo' }),
      },
    ]);
  });

  it('maps multi-variant product names without losing variant identity', () => {
    const canonical = SapoToCanonicalMapper.productToCatalog({
      id: 1002,
      name: 'Hat cho meo',
      status: 'active',
      variants: [
        { id: 2101, product_id: 1002, name: '1kg', option1: '1kg', price: 120000 },
        { id: 2102, product_id: 1002, name: '3kg', option1: '3kg', price: 320000 },
      ],
    });

    expect(canonical.product.name).toBe('Hat cho meo');
    expect(canonical.variants.map((variant: { name: string }) => variant.name)).toEqual([
      '1kg',
      '3kg',
    ]);
    expect(
      canonical.variants.map((variant: { variantLabel: string | null }) => variant.variantLabel),
    ).toEqual(['1kg', '3kg']);
  });

  it('keeps products without SKU importable by external IDs', () => {
    const canonical = SapoToCanonicalMapper.productToCatalog({
      id: 1003,
      name: 'Sua tam',
      status: 'active',
      variants: [{ id: 2201, product_id: 1003, price: 90000 }],
    });

    expect(canonical.product.externalId).toBe('1003');
    expect(canonical.variants[0]).toMatchObject({
      externalId: '2201',
      sku: null,
      barcode: null,
    });
  });

  it('maps a Sapo order to canonical order and product lines', () => {
    const order = SapoToCanonicalMapper.orderToCommerce({
      id: 3001,
      name: '#1001',
      order_number: '1001',
      customer: { id: 4001, name: 'Nguyen Van A' },
      financial_status: 'paid',
      fulfillment_status: 'fulfilled',
      status: 'closed',
      subtotal_price: 200000,
      total_discounts: 10000,
      total_tax: 0,
      total_price: 190000,
      note: 'Giao trong ngay',
      processed_at: '2026-05-16T03:00:00Z',
      order_line_items: [
        {
          id: 5001,
          product_id: 1001,
          variant_id: 2001,
          sku: 'SKU-001',
          name: 'Pate ca ngu',
          quantity: 2,
          price: 100000,
          total_discount: 10000,
          taxable: true,
          tax_lines: [{ rate: 0.08 }],
        },
      ],
    });

    expect(order.order).toMatchObject({
      externalId: '3001',
      orderNumber: '1001',
      customerName: 'Nguyen Van A',
      paymentStatus: 'PAID',
      fulfillmentStatus: 'FULFILLED',
      status: 'COMPLETED',
      total: 190000,
    });
    expect(order.lines).toEqual([
      expect.objectContaining({
        externalId: '5001',
        externalProductId: '1001',
        externalVariantId: '2001',
        sku: 'SKU-001',
        quantity: 2,
        unitPrice: 100000,
        discount: 10000,
        vatRate: 8,
      }),
    ]);
  });

  it('keeps Sapo order location id for branch mapping', () => {
    const mapped = SapoToCanonicalMapper.orderToCommerce({
      id: 3002,
      order_number: '1002',
      location_id: 54943,
      financial_status: 'paid',
      total_price: 120000,
      order_line_items: [],
    });

    expect(mapped.order.externalLocationId).toBe('54943');
    expect(mapped.order.metadata).toEqual(expect.objectContaining({ locationId: 54943 }));
  });
});
