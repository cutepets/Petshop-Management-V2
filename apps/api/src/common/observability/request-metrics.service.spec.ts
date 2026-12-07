import { vi } from 'vitest';
import { RequestMetricsService } from './request-metrics.service.js';

describe('RequestMetricsService', () => {
  it('records request count, errors and latency by route', () => {
    const service = new RequestMetricsService();
    let finish: (() => void) | undefined;
    const response = {
      statusCode: 500,
      once: vi.fn((_event: string, callback: () => void) => {
        finish = callback;
      }),
    };
    const request = { method: 'GET', path: '/api/health', route: { path: '/health' } };
    const next = vi.fn();

    service.middleware(request as any, response as any, next);
    expect(next).toHaveBeenCalled();
    finish?.();

    expect(service.snapshot()).toMatchObject({
      requests: 1,
      errors: 1,
      endpoints: [expect.objectContaining({ route: 'GET /health', requests: 1, errors: 1 })],
    });
  });
});
