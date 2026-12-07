import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database/database.service.js';
import { QueueService } from './modules/queue/queue.service.js';
import { RequestMetricsService } from './common/observability/request-metrics.service.js';

@Injectable()
export class HealthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly queue: QueueService,
    private readonly metrics: RequestMetricsService,
  ) {}

  async readiness() {
    let database: 'healthy' | 'unavailable' = 'healthy';
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      database = 'unavailable';
    }

    const queue = this.queue.getDiagnostics();
    const ready = database === 'healthy' && queue.status === 'healthy';
    return {
      ready,
      checks: { database, queue: queue.status },
      ...(ready ? {} : { reason: 'One or more required dependencies are unavailable' }),
      generatedAt: new Date().toISOString(),
    };
  }

  metricsSnapshot() {
    return {
      requests: this.metrics.snapshot(),
      queue: this.queue.getDiagnostics().metrics,
    };
  }
}
