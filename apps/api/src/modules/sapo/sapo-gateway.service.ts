import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const DEFAULT_SAPO_WEBHOOK_TOPICS = [
  'products/create',
  'products/update',
  'products/delete',
  'orders/create',
  'orders/update',
  'orders/cancelled',
  'orders/finalized',
  'orders/fulfilled',
  'orders/paid',
  'stock_transfers/create',
  'stock_transfers/update',
  'stock_transfers/cancel',
  'stock_transfers/receive',
  'stock_transfers/ship',
  'purchase_orders/create',
  'purchase_orders/update',
  'purchase_orders/cancelled',
  'purchase_orders/active',
  'purchase_orders/close',
  'purchase_orders/receipts',
  'purchase_orders/transactions',
  'purchase_orders/refunds',
] as const;

export type SapoGatewaySettingsInput = {
  gatewayBaseUrl: string;
  subdomain: string;
  apiKey?: string;
  accessToken?: string;
  secretKey?: string;
  locationId?: string;
  webhookUrl?: string;
  forwardUrl?: string;
  forwardSecret?: string;
  topicForwardUrls?: Record<string, string>;
  retentionDays?: number;
  concurrency?: number;
  rateDelayMs?: number;
  maxBatchSize?: number;
};

@Injectable()
export class SapoGatewayService {
  constructor(private readonly configService: ConfigService) {}

  async configureGateway(input: SapoGatewaySettingsInput) {
    const gatewayBaseUrl = this.normalizeBaseUrl(input.gatewayBaseUrl);
    const body = {
      subdomain: input.subdomain,
      apiKey: input.apiKey,
      accessToken: input.accessToken,
      secretKey: input.secretKey,
      locationId: input.locationId,
      webhookUrl: input.webhookUrl ?? `${gatewayBaseUrl}/api/webhook`,
      forwardUrl: input.forwardUrl ?? this.defaultForwardUrl(),
      forwardSecret: input.forwardSecret,
      topicForwardUrls: input.topicForwardUrls ? JSON.stringify(input.topicForwardUrls) : undefined,
      retentionDays: input.retentionDays,
      concurrency: input.concurrency,
      rateDelayMs: input.rateDelayMs,
      maxBatchSize: input.maxBatchSize,
    };

    return this.requestJson(`${gatewayBaseUrl}/api/settings`, {
      method: 'PUT',
      body,
    });
  }

  async testSapoConnection(input: {
    gatewayBaseUrl: string;
    subdomain: string;
    accessToken?: string;
  }) {
    const gatewayBaseUrl = this.normalizeBaseUrl(input.gatewayBaseUrl);
    return this.requestJson(`${gatewayBaseUrl}/api/test-connection`, {
      method: 'POST',
      body: {
        subdomain: input.subdomain,
        accessToken: input.accessToken,
      },
    });
  }

  async getGatewayHealth(input: { gatewayBaseUrl: string }) {
    const gatewayBaseUrl = this.normalizeBaseUrl(input.gatewayBaseUrl);
    return this.requestJson(`${gatewayBaseUrl}/api/health`, { method: 'GET' });
  }

  async getWorkerStatus(input: { gatewayBaseUrl: string }) {
    const gatewayBaseUrl = this.normalizeBaseUrl(input.gatewayBaseUrl);
    return this.requestJson(`${gatewayBaseUrl}/api/queue/process`, { method: 'GET' });
  }

  async registerWebhooks(input: {
    gatewayBaseUrl: string;
    webhookUrl?: string;
    topics?: string[];
  }) {
    const gatewayBaseUrl = this.normalizeBaseUrl(input.gatewayBaseUrl);
    const topics = input.topics?.length ? input.topics : [...DEFAULT_SAPO_WEBHOOK_TOPICS];
    const results = [];

    for (const topic of topics) {
      results.push(
        await this.requestJson(`${gatewayBaseUrl}/api/subscriptions`, {
          method: 'POST',
          body: {
            topic,
            address: input.webhookUrl ?? `${gatewayBaseUrl}/api/webhook`,
          },
        }),
      );
    }

    return { success: true, count: results.length, results };
  }

  defaultWebhookUrl(gatewayBaseUrl: string) {
    return `${this.normalizeBaseUrl(gatewayBaseUrl)}/api/webhook`;
  }

  defaultForwardUrl() {
    const publicUrl = this.configService.get<string>('PETSHOP_API_PUBLIC_URL', '');
    const normalized = publicUrl.replace(/\/+$/, '');
    return normalized ? `${normalized}/sapo/webhook/gateway` : '/sapo/webhook/gateway';
  }

  private async requestJson(
    url: string,
    options: { method: 'GET' | 'POST' | 'PUT'; body?: unknown },
  ) {
    const response = await fetch(url, {
      method: options.method,
      headers: this.buildHeaders(),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((data as any)?.error ?? `Webhook-SAPO gateway error ${response.status}`);
    }

    return data;
  }

  private buildHeaders() {
    const token = this.configService.get<string>('SAPO_GATEWAY_ADMIN_TOKEN', '');
    return {
      'Content-Type': 'application/json',
      ...(token ? { 'X-Gateway-Admin-Token': token } : {}),
    };
  }

  private normalizeBaseUrl(value: string) {
    const trimmed = value.trim().replace(/\/+$/, '');
    if (!trimmed) {
      throw new Error('Webhook-SAPO gateway URL is required');
    }
    return trimmed;
  }
}
