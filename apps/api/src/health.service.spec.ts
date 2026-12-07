import { HealthService } from './health.service.js';

describe('HealthService', () => {
  it('reports database and queue readiness without exposing dependency errors', async () => {
    const service = new HealthService(
      { $queryRaw: jest.fn().mockResolvedValue([{ ok: 1 }]) } as any,
      {
        getDiagnostics: jest.fn().mockReturnValue({ status: 'healthy', metrics: { active: 0 } }),
      } as any,
      { snapshot: jest.fn().mockReturnValue({ requests: 2, errors: 0, endpoints: [] }) } as any,
    );

    await expect(service.readiness()).resolves.toMatchObject({
      ready: true,
      checks: { database: 'healthy', queue: 'healthy' },
    });
  });

  it('marks readiness unavailable when a required dependency fails', async () => {
    const service = new HealthService(
      {
        $queryRaw: jest.fn().mockRejectedValue(new Error('database secret must not escape')),
      } as any,
      { getDiagnostics: jest.fn().mockReturnValue({ status: 'degraded', metrics: {} }) } as any,
      { snapshot: jest.fn() } as any,
    );

    const report = await service.readiness();
    expect(report).toMatchObject({
      ready: false,
      checks: { database: 'unavailable', queue: 'degraded' },
    });
    expect(JSON.stringify(report)).not.toContain('database secret');
  });
});
