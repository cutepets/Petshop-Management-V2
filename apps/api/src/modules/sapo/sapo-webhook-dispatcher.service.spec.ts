import { vi } from 'vitest';
import { SapoWebhookDispatcherService } from './sapo-webhook-dispatcher.service.js';

describe('SapoWebhookDispatcherService', () => {
  const buildSapoService = () => ({
    getProduct: vi.fn(),
    getOrder: vi.fn(),
  });

  const buildSyncService = () => ({
    importCatalogProduct: vi.fn(),
    recordOrderMirror: vi.fn(),
    markSyncEventProcessed: vi.fn(),
    markSyncEventFailed: vi.fn(),
  });

  it('refetches and imports the latest product state for product webhooks', async () => {
    const sapoService = buildSapoService();
    const syncService = buildSyncService();
    sapoService.getProduct.mockResolvedValue({
      id: 1001,
      name: 'Pate ca ngu',
      variants: [{ id: 2001, product_id: 1001, price: 25000 }],
    });
    const dispatcher = new SapoWebhookDispatcherService(sapoService as any, syncService as any);

    await dispatcher.dispatch({
      eventId: 'event-1',
      workspaceId: 'workspace-a',
      topic: 'products/update',
      payload: { id: 1001, name: 'stale name' },
    });

    expect(sapoService.getProduct).toHaveBeenCalledWith(1001, 'workspace-a');
    expect(syncService.importCatalogProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        product: expect.objectContaining({ externalId: '1001', name: 'Pate ca ngu' }),
      }),
      'workspace-a',
    );
    expect(syncService.markSyncEventProcessed).toHaveBeenCalledWith('workspace-a', 'event-1');
  });

  it('refetches and mirrors the latest order state for order webhooks', async () => {
    const sapoService = buildSapoService();
    const syncService = buildSyncService();
    sapoService.getOrder.mockResolvedValue({
      id: 3001,
      order_number: '1001',
      financial_status: 'paid',
      total_price: 190000,
      order_line_items: [],
    });
    const dispatcher = new SapoWebhookDispatcherService(sapoService as any, syncService as any);

    await dispatcher.dispatch({
      eventId: 'event-2',
      workspaceId: 'workspace-a',
      topic: 'orders/create',
      payload: { id: 3001, total_price: 1000 },
    });

    expect(sapoService.getOrder).toHaveBeenCalledWith(3001, 'workspace-a');
    expect(syncService.recordOrderMirror).toHaveBeenCalledWith(
      expect.objectContaining({
        order: expect.objectContaining({ externalId: '3001', total: 190000 }),
      }),
      'workspace-a',
    );
    expect(syncService.markSyncEventProcessed).toHaveBeenCalledWith('workspace-a', 'event-2');
  });

  it('marks unknown topics as processed without mutating local data', async () => {
    const sapoService = buildSapoService();
    const syncService = buildSyncService();
    const dispatcher = new SapoWebhookDispatcherService(sapoService as any, syncService as any);

    await dispatcher.dispatch({
      eventId: 'event-3',
      workspaceId: 'workspace-a',
      topic: 'customers/update',
      payload: { id: 9001 },
    });

    expect(sapoService.getProduct).not.toHaveBeenCalled();
    expect(sapoService.getOrder).not.toHaveBeenCalled();
    expect(syncService.importCatalogProduct).not.toHaveBeenCalled();
    expect(syncService.recordOrderMirror).not.toHaveBeenCalled();
    expect(syncService.markSyncEventProcessed).toHaveBeenCalledWith('workspace-a', 'event-3');
  });
});
