import { vi } from 'vitest';
import { SapoService } from './sapo.service.js';

describe('SapoService runtime connection config', () => {
  beforeEach(() => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ products: [] }),
    })) as any;
  });

  it('uses the active Sapo external connection before env defaults', async () => {
    const config = {
      get: vi.fn((key: string, fallback?: unknown) => {
        const values: Record<string, unknown> = {
          SAPO_DOMAIN: 'env-store.mysapogo.com',
          SAPO_ACCESS_TOKEN: 'env-token',
        };
        return values[key] ?? fallback;
      }),
    };
    const db = {
      externalConnection: {
        findFirst: vi.fn(async () => ({
          tenantDomain: 'https://cutepets-pk.mysapogo.com',
          accessTokenEnc: 'connection-token',
        })),
      },
    };
    const service = new SapoService(config as any, db as any);

    await service.listProducts('workspace-a');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://cutepets-pk.mysapogo.com/admin/products.json',
      {
        headers: {
          'X-Sapo-Access-Token': 'connection-token',
          Accept: 'application/json',
        },
      },
    );
  });

  it('uses the workspace connection for VietQR order and QR requests', async () => {
    const config = {
      get: vi.fn((key: string, fallback?: unknown) => {
        const values: Record<string, unknown> = {
          SAPO_DOMAIN: 'env-store.mysapogo.com',
          SAPO_ACCESS_TOKEN: 'env-token',
          SAPO_LOCATION_ID: 54943,
        };
        return values[key] ?? fallback;
      }),
    };
    const db = {
      externalConnection: {
        findFirst: vi.fn(async () => ({
          tenantDomain: 'https://workspace-store.mysapogo.com',
          accessTokenEnc: 'workspace-token',
        })),
      },
    };
    const responses = [
      {
        ok: true,
        json: async () => ({ order: { id: 42, prepayments: [{ id: 99 }] } }),
      },
      {
        ok: true,
        json: async () => ({ qr_url: 'qr://workspace', bank_account: '123' }),
      },
    ];
    global.fetch = vi.fn(async () => responses.shift() as any) as any;
    const service = new SapoService(config as any, db as any);

    await expect(
      service.createVietQrPaymentRequest(120000, 'order-note', 'workspace-a'),
    ).resolves.toMatchObject({
      success: true,
      orderId: 42,
      paymentId: 99,
      qrUrl: 'qr://workspace',
    });

    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      'https://workspace-store.mysapogo.com/admin/orders.json',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-Sapo-Access-Token': 'workspace-token' }),
      }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      'https://workspace-store.mysapogo.com/admin/orders/42/prepayments/99/qr_code.json',
      {
        headers: { 'X-Sapo-Access-Token': 'workspace-token' },
      },
    );
  });
});
