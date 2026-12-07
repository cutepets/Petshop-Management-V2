import { vi } from 'vitest';
import { SapoGatewayService } from './sapo-gateway.service.js';

describe('SapoGatewayService', () => {
  const buildService = () => {
    const config = {
      get: vi.fn((key: string, fallback?: string) => {
        const values: Record<string, string> = {
          SAPO_GATEWAY_ADMIN_TOKEN: 'admin-token',
          PETSHOP_API_PUBLIC_URL: 'https://petshop.example.com/api',
        };
        return values[key] ?? fallback;
      }),
    };
    return new SapoGatewayService(config as any);
  };

  beforeEach(() => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    })) as any;
  });

  it('saves gateway settings with service-token auth and derived URLs', async () => {
    const service = buildService();

    await service.configureGateway({
      gatewayBaseUrl: 'https://gateway.example.com',
      subdomain: 'cutepets-pk',
      apiKey: 'api-key',
      accessToken: 'access-token',
      secretKey: 'secret-key',
      forwardSecret: 'forward-secret',
    });

    expect(global.fetch).toHaveBeenCalledWith('https://gateway.example.com/api/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Admin-Token': 'admin-token',
      },
      body: JSON.stringify({
        subdomain: 'cutepets-pk',
        apiKey: 'api-key',
        accessToken: 'access-token',
        secretKey: 'secret-key',
        locationId: undefined,
        webhookUrl: 'https://gateway.example.com/api/webhook',
        forwardUrl: 'https://petshop.example.com/api/sapo/webhook/gateway',
        forwardSecret: 'forward-secret',
        topicForwardUrls: undefined,
        retentionDays: undefined,
        concurrency: undefined,
        rateDelayMs: undefined,
        maxBatchSize: undefined,
      }),
    });
  });

  it('registers each requested topic through the gateway subscription API', async () => {
    const service = buildService();

    await service.registerWebhooks({
      gatewayBaseUrl: 'https://gateway.example.com',
      webhookUrl: 'https://gateway.example.com/api/webhook',
      topics: ['products/update', 'orders/create'],
    });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      'https://gateway.example.com/api/subscriptions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gateway-Admin-Token': 'admin-token',
        },
        body: JSON.stringify({
          topic: 'products/update',
          address: 'https://gateway.example.com/api/webhook',
        }),
      },
    );
  });
});
