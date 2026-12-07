import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ActorContext } from '@petshop/shared';
import {
  createBullMqQueueRuntime,
  createInMemoryQueueRuntime,
  queueJobCatalog,
  type QueueJobPayloadMap,
  type QueueJobStatus,
  type QueueRuntime,
} from '@petshop/queue';

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly runtime: QueueRuntime;

  constructor(@Optional() private readonly config?: ConfigService) {
    const mode =
      this.config?.get<string>('QUEUE_RUNTIME') ?? process.env['QUEUE_RUNTIME'] ?? 'memory';
    const redisUrl = this.config?.get<string>('REDIS_URL') ?? process.env['REDIS_URL'];

    if (mode === 'redis' && redisUrl) {
      this.runtime = createBullMqQueueRuntime(redisUrl, {
        workerName: 'petshop-api-producer',
        onError: (error) => this.logger.error(`BullMQ runtime error: ${error.message}`),
      });
      return;
    }

    this.runtime = createInMemoryQueueRuntime();
    if (mode === 'redis' && !redisUrl) {
      this.logger.warn(
        'QUEUE_RUNTIME=redis but REDIS_URL is missing; using in-memory queue runtime',
      );
    }
  }

  onModuleInit() {
    if (this.runtime.kind !== 'memory') return;

    this.runtime.process(queueJobCatalog.uploadCleanup, (job) => {
      this.logger.debug(`Tracked upload cleanup job ${job.id}`);
    });

    this.runtime.process(queueJobCatalog.reportExport, (job) => {
      this.logger.debug(`Tracked report export job ${job.id}`);
    });

    this.runtime.process(queueJobCatalog.lowStockAlert, (job) => {
      this.logger.debug(`Tracked low-stock alert job ${job.id}`);
    });

    this.runtime.process(queueJobCatalog.paymentPostprocess, (job) => {
      this.logger.debug(`Tracked payment postprocess job ${job.id}`);
    });
  }

  async onModuleDestroy() {
    await this.runtime.close();
  }

  getDiagnostics() {
    if (this.runtime.kind === 'bullmq') {
      return {
        status: 'healthy' as const,
        detail: 'BullMQ runtime is configured with Redis; API enqueues jobs for the worker process',
        metrics: this.runtime.getMetrics(),
      };
    }

    return {
      status: 'degraded' as const,
      detail:
        'Queue runtime is in-memory; Redis/BullMQ persistence is not configured in this environment',
      metrics: this.runtime.getMetrics(),
    };
  }

  private context(actor?: ActorContext) {
    return {
      workspaceId: actor?.workspaceId ?? 'system',
      branchId: actor?.branchId ?? null,
      actorId: actor?.userId ?? null,
      source: actor ? ('api' as const) : ('system' as const),
      requestId: actor?.requestId ?? null,
    };
  }

  async enqueueUploadCleanup(payload: QueueJobPayloadMap['upload.cleanup'], actor?: ActorContext) {
    return this.runtime.enqueue(queueJobCatalog.uploadCleanup, payload, this.context(actor));
  }

  async enqueueReportExport(payload: QueueJobPayloadMap['report.export'], actor?: ActorContext) {
    return this.runtime.enqueue(queueJobCatalog.reportExport, payload, this.context(actor));
  }

  async enqueueLowStockAlert(payload: QueueJobPayloadMap['stock.low_alert'], actor?: ActorContext) {
    return this.runtime.enqueue(queueJobCatalog.lowStockAlert, payload, this.context(actor));
  }

  async enqueuePaymentPostprocess(
    payload: QueueJobPayloadMap['payment.postprocess'],
    actor?: ActorContext,
  ) {
    return this.runtime.enqueue(queueJobCatalog.paymentPostprocess, payload, this.context(actor));
  }

  async enqueueStorageOrphanCleanup(
    payload: QueueJobPayloadMap['storage.orphan_cleanup'] = {},
    actor?: ActorContext,
  ) {
    return this.runtime.enqueue(queueJobCatalog.storageOrphanCleanup, payload, this.context(actor));
  }

  async getJobStatus(jobId: string, workspaceId: string): Promise<QueueJobStatus> {
    const status = await this.runtime.getStatus(jobId);
    if (!status || status.envelope?.workspaceId !== workspaceId) {
      throw new NotFoundException('Job not found');
    }
    return status;
  }

  async replayJob(jobId: string, workspaceId: string) {
    const status = await this.getJobStatus(jobId, workspaceId);
    const replayed = await this.runtime.replay(status.id);
    if (!replayed) throw new NotFoundException('Replay source not found');
    return replayed;
  }
}
