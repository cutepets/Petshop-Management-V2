import { vi } from 'vitest';
import { DiagnosticsService } from './diagnostics.service.js';

describe('DiagnosticsService', () => {
  const build = (overrides: any = {}) =>
    new DiagnosticsService(
      { $queryRaw: vi.fn().mockResolvedValue([{ ok: 1 }]) } as any,
      {
        get: vi.fn((key: string) =>
          key === 'DATABASE_URL'
            ? 'postgres://local'
            : key === 'JWT_SECRET'
              ? 'jwt'
              : key === 'APP_SECRET_ENCRYPTION_KEY'
                ? 'secret'
                : undefined,
        ),
      } as any,
      { getDiagnostics: vi.fn(() => ({ status: 'degraded', detail: 'in-memory' })) } as any,
    );

  it('reports infrastructure findings without reading global sync records', async () => {
    const service = build({ events: [{ id: 'event-1' }], conflicts: [{ id: 'conflict-1' }] });
    const report = await service.run();
    expect(report.status).toBe('degraded');
    expect(report.findings.find((finding) => finding.id === 'failed-jobs')).toBeUndefined();
    expect(report.findings.find((finding) => finding.id === 'sync-conflicts')).toBeUndefined();
  });

  it('marks database failures as unavailable without exposing secrets', async () => {
    const service = build();
    (service as any).db.$queryRaw.mockRejectedValue(new Error('connection refused'));
    const report = await service.run();
    expect(report.findings.find((finding) => finding.id === 'database')).toMatchObject({
      status: 'unavailable',
      detail: 'connection refused',
    });
    expect(JSON.stringify(report)).not.toContain('postgres://');
  });
});
