import { vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import * as crypto from 'crypto';
import { SapoController } from './sapo.controller.js';

describe('SapoController gateway webhook', () => {
  const buildController = () => {
    const sapoService = {
      verifySapoWebhook: vi.fn(),
    };
    const sapoSyncService = {
      getGatewayForwardSecret: vi.fn(async () => 'gateway-secret'),
      findConnectionByGatewaySecret: vi.fn(async () => ({ workspaceId: 'workspace-a' })),
      findConnectionForTenant: vi.fn(async () => ({ workspaceId: 'workspace-a' })),
      recordSyncEvent: vi.fn(async () => ({ status: 'RECEIVED' })),
    };
    const sapoWebhookDispatcher = {
      dispatch: vi.fn(async () => undefined),
    };
    const sapoReconciliationService = {};
    const sapoGatewayService = {};

    return {
      controller: new SapoController(
        sapoService as any,
        sapoSyncService as any,
        sapoWebhookDispatcher as any,
        sapoReconciliationService as any,
        sapoGatewayService as any,
      ),
      sapoSyncService,
      sapoWebhookDispatcher,
    };
  };

  const buildResponse = () => {
    const response = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };
    return response as unknown as Response;
  };

  it('rejects gateway webhooks with an invalid forward signature', async () => {
    const { controller } = buildController();
    const payload = { event_id: 10, topic: 'products/update', id: 1001 };

    await expect(
      controller.handleGatewayWebhook(buildResponse(), 'bad-signature', payload),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('records and dispatches gateway webhooks with a valid forward signature', async () => {
    const { controller, sapoSyncService, sapoWebhookDispatcher } = buildController();
    const payload = { event_id: 10, topic: 'products/update', id: 1001 };
    const signature = crypto
      .createHmac('sha256', 'gateway-secret')
      .update(JSON.stringify(payload))
      .digest('hex');
    const response = buildResponse();

    await controller.handleGatewayWebhook(response, signature, payload);

    expect(sapoSyncService.recordSyncEvent).toHaveBeenCalledWith({
      workspaceId: 'workspace-a',
      externalEventId: 'gateway:products/update:10',
      topic: 'products/update',
      payload,
    });
    expect(sapoWebhookDispatcher.dispatch).toHaveBeenCalledWith({
      eventId: 'gateway:products/update:10',
      workspaceId: 'workspace-a',
      topic: 'products/update',
      payload,
    });
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.send).toHaveBeenCalledWith('OK');
  });

  it('does not dispatch duplicated gateway events', async () => {
    const { controller, sapoSyncService, sapoWebhookDispatcher } = buildController();
    const payload = { event_id: 10, topic: 'orders/create', id: 3001 };
    sapoSyncService.recordSyncEvent.mockResolvedValueOnce({ status: 'DUPLICATE' });
    const signature = crypto
      .createHmac('sha256', 'gateway-secret')
      .update(JSON.stringify(payload))
      .digest('hex');

    await controller.handleGatewayWebhook(buildResponse(), signature, payload);

    expect(sapoWebhookDispatcher.dispatch).not.toHaveBeenCalled();
  });
});
