import { randomUUID } from 'node:crypto';
import { Job, Queue, Worker, type JobsOptions } from 'bullmq';

export const QUEUE_SCHEMA_VERSION = 1;
export const DEFAULT_QUEUE_TIMEOUT_MS = 30_000;

export type QueueJobName =
  | 'session.cleanup'
  | 'upload.cleanup'
  | 'report.export'
  | 'stock.low_alert'
  | 'payment.postprocess'
  | 'storage.orphan_cleanup'
  | 'ai.retention';

export type QueueJobPayloadMap = {
  'session.cleanup': { sessionId?: string; userId?: string; olderThan?: string };
  'upload.cleanup': { url: string; reason?: string };
  'report.export': { reportType: string; requestedBy: string; params?: Record<string, unknown> };
  'stock.low_alert': {
    branchId: string;
    productId: string;
    productVariantId?: string | null;
    stock: number;
    minStock: number;
  };
  'payment.postprocess': {
    paymentId: string;
    orderId?: string | null;
    transactionId?: string | null;
  };
  'storage.orphan_cleanup': { retentionDays?: number; limit?: number };
  'ai.retention': { retentionDays?: number; limit?: number };
};

export type QueueJobSource = 'api' | 'worker' | 'system' | 'replay';

export type QueueJobContext = {
  workspaceId?: string;
  branchId?: string | null;
  actorId?: string | null;
  source?: QueueJobSource;
  requestId?: string | null;
  idempotencyKey?: string;
  jobId?: string;
  attempts?: number;
  timeoutMs?: number;
};

export type QueueJobEnvelope<TName extends QueueJobName = QueueJobName> = {
  jobId: string;
  workspaceId: string;
  branchId: string | null;
  actor: {
    userId: string | null;
    source: QueueJobSource;
    requestId: string | null;
  };
  idempotencyKey: string;
  schemaVersion: number;
  createdAt: string;
  timeoutMs: number;
  maxAttempts: number;
  payload: QueueJobPayloadMap[TName];
};

export type QueueJob<TName extends QueueJobName = QueueJobName> = {
  id: string;
  name: TName;
  payload: QueueJobPayloadMap[TName];
  envelope: QueueJobEnvelope<TName>;
  attempts: number;
  createdAt: Date;
};

export type QueueJobHandler<TName extends QueueJobName = QueueJobName> = (
  job: QueueJob<TName>,
) => Promise<void> | void;

export type QueueJobStatus = {
  id: string;
  name: QueueJobName;
  state: string;
  attemptsMade: number;
  failedReason: string | null;
  envelope: QueueJobEnvelope | null;
};

export type QueueRuntimeMetrics = {
  enqueued: number;
  active: number;
  completed: number;
  failed: number;
  deadLettered: number;
};

export interface QueueRuntime {
  readonly kind: 'memory' | 'bullmq';
  enqueue<TName extends QueueJobName>(
    name: TName,
    payload: QueueJobPayloadMap[TName],
    context?: QueueJobContext,
  ): Promise<QueueJob<TName>>;
  process<TName extends QueueJobName>(name: TName, handler: QueueJobHandler<TName>): void;
  drain(): Promise<void>;
  getStatus(jobId: string): Promise<QueueJobStatus | null>;
  replay(jobId: string): Promise<QueueJob | null>;
  getMetrics(): QueueRuntimeMetrics;
  close(): Promise<void>;
}

function buildEnvelope<TName extends QueueJobName>(
  name: TName,
  payload: QueueJobPayloadMap[TName],
  context: QueueJobContext = {},
): QueueJobEnvelope<TName> {
  const jobId = context.jobId ?? randomUUID();
  return {
    jobId,
    workspaceId: context.workspaceId?.trim() || 'system',
    branchId: context.branchId ?? null,
    actor: {
      userId: context.actorId ?? null,
      source: context.source ?? 'system',
      requestId: context.requestId ?? null,
    },
    idempotencyKey: context.idempotencyKey?.trim() || `${name}:${jobId}`,
    schemaVersion: QUEUE_SCHEMA_VERSION,
    createdAt: new Date().toISOString(),
    timeoutMs: Math.max(1_000, context.timeoutMs ?? DEFAULT_QUEUE_TIMEOUT_MS),
    maxAttempts: Math.max(1, context.attempts ?? 3),
    payload,
  };
}

function fromEnvelope<TName extends QueueJobName>(
  id: string,
  name: TName,
  envelope: QueueJobEnvelope<TName>,
  attempts: number,
): QueueJob<TName> {
  return {
    id,
    name,
    payload: envelope.payload,
    envelope,
    attempts,
    createdAt: new Date(envelope.createdAt),
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Queue job timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function createInMemoryQueueRuntime(): QueueRuntime {
  const handlers = new Map<QueueJobName, QueueJobHandler<any>>();
  const pending: QueueJob[] = [];
  const statuses = new Map<string, QueueJobStatus>();
  const metrics: QueueRuntimeMetrics = {
    enqueued: 0,
    active: 0,
    completed: 0,
    failed: 0,
    deadLettered: 0,
  };

  return {
    kind: 'memory' as const,
    async enqueue(name, payload, context = {}) {
      const envelope = buildEnvelope(name, payload, context);
      const job = fromEnvelope(envelope.jobId, name, envelope, 0);
      pending.push(job);
      statuses.set(job.id, {
        id: job.id,
        name,
        state: 'waiting',
        attemptsMade: 0,
        failedReason: null,
        envelope,
      });
      metrics.enqueued += 1;
      return job;
    },
    process(name, handler) {
      handlers.set(name, handler);
    },
    async drain() {
      while (pending.length > 0) {
        const job = pending.shift()!;
        const status = statuses.get(job.id);
        const maxAttempts = job.envelope.maxAttempts;
        let completed = false;

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          const handler = handlers.get(job.name);
          if (!handler) {
            status && (status.state = 'failed');
            status && (status.failedReason = `No handler registered for queue job ${job.name}`);
            metrics.failed += 1;
            break;
          }

          metrics.active += 1;
          if (status) {
            status.state = 'active';
            status.attemptsMade = attempt;
          }
          try {
            await withTimeout(Promise.resolve(handler(job)), job.envelope.timeoutMs);
            if (status) status.state = 'completed';
            metrics.completed += 1;
            completed = true;
            break;
          } catch (error) {
            if (attempt === maxAttempts) {
              if (status) {
                status.state = 'failed';
                status.failedReason = error instanceof Error ? error.message : String(error);
              }
              metrics.failed += 1;
            }
          } finally {
            metrics.active = Math.max(0, metrics.active - 1);
          }
        }

        if (!completed && status?.state === 'failed') metrics.deadLettered += 1;
      }
    },
    async getStatus(jobId) {
      return statuses.get(jobId) ?? null;
    },
    async replay(jobId) {
      const current = statuses.get(jobId);
      if (!current?.envelope) return null;
      const replayEnvelope = {
        ...current.envelope,
        jobId: randomUUID(),
        idempotencyKey: `${current.envelope.idempotencyKey}:replay:${Date.now()}`,
        actor: { ...current.envelope.actor, source: 'replay' as const },
        createdAt: new Date().toISOString(),
      };
      const replayed = fromEnvelope(replayEnvelope.jobId, current.name, replayEnvelope, 0);
      pending.push(replayed);
      statuses.set(replayed.id, {
        id: replayed.id,
        name: replayed.name,
        state: 'waiting',
        attemptsMade: 0,
        failedReason: null,
        envelope: replayEnvelope,
      });
      metrics.enqueued += 1;
      return replayed;
    },
    getMetrics() {
      return { ...metrics };
    },
    async close() {},
  };
}

export interface BullMqQueueRuntimeOptions {
  queueName?: string;
  workerName?: string;
  deadLetterQueueName?: string;
  concurrency?: number;
  onError?: (error: Error) => void;
  onLog?: (event: Record<string, unknown>) => void;
}

function fromBullJob<TName extends QueueJobName>(
  job: Job<QueueJobEnvelope<TName>, unknown, TName>,
): QueueJob<TName> {
  const envelope = job.data;
  return fromEnvelope(String(job.id ?? envelope.jobId), job.name, envelope, job.attemptsMade);
}

export function createBullMqQueueRuntime(
  redisUrl: string,
  options: BullMqQueueRuntimeOptions = {},
): QueueRuntime {
  const queueName = options.queueName ?? 'petshop';
  const deadLetterQueueName = options.deadLetterQueueName ?? `${queueName}-dlq`;
  const connection = { url: redisUrl, maxRetriesPerRequest: null };
  const queue = new Queue<QueueJobEnvelope>(queueName, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: { age: 86400, count: 1000 },
      removeOnFail: { age: 604800, count: 5000 },
    },
  });
  const deadLetterQueue = new Queue<
    QueueJobEnvelope & { failure?: { message: string; attempts: number } }
  >(deadLetterQueueName, {
    connection,
    defaultJobOptions: { removeOnComplete: { age: 604800, count: 5000 } },
  });
  if (options.onError) {
    queue.on('error', options.onError);
    deadLetterQueue.on('error', options.onError);
  }

  const handlers = new Map<QueueJobName, QueueJobHandler<any>>();
  const metrics: QueueRuntimeMetrics = {
    enqueued: 0,
    active: 0,
    completed: 0,
    failed: 0,
    deadLettered: 0,
  };
  let worker: Worker<QueueJobEnvelope> | null = null;
  let closed = false;

  const ensureWorker = () => {
    if (worker || closed) return;

    worker = new Worker<QueueJobEnvelope>(
      queueName,
      async (job) => {
        const handler = handlers.get(job.name as QueueJobName);
        if (!handler) throw new Error(`No handler registered for queue job ${job.name}`);
        const envelope = job.data;
        if (
          !envelope?.workspaceId ||
          !envelope?.idempotencyKey ||
          envelope.schemaVersion !== QUEUE_SCHEMA_VERSION
        ) {
          throw new Error(`Invalid queue envelope for job ${job.id}`);
        }
        metrics.active += 1;
        options.onLog?.({
          level: 'info',
          event: 'job.active',
          jobId: job.id,
          jobName: job.name,
          workspaceId: envelope.workspaceId,
          attempt: job.attemptsMade + 1,
        });
        try {
          await withTimeout(
            Promise.resolve(
              handler(
                fromBullJob(job as Job<QueueJobEnvelope<QueueJobName>, unknown, QueueJobName>),
              ),
            ),
            envelope.timeoutMs,
          );
          metrics.completed += 1;
          options.onLog?.({
            level: 'info',
            event: 'job.completed',
            jobId: job.id,
            jobName: job.name,
            workspaceId: envelope.workspaceId,
            attempts: job.attemptsMade + 1,
          });
        } finally {
          metrics.active = Math.max(0, metrics.active - 1);
        }
      },
      {
        connection,
        ...(options.workerName ? { name: options.workerName } : {}),
        concurrency: options.concurrency ?? 4,
        autorun: true,
      },
    );

    worker.on('completed', (job) => {
      options.onLog?.({ level: 'info', event: 'job.completed', jobId: job.id, jobName: job.name });
    });
    worker.on('failed', (job, error) => {
      metrics.failed += 1;
      options.onError?.(error);
      options.onLog?.({
        level: 'error',
        event: 'job.failed',
        jobId: job?.id,
        jobName: job?.name,
        attempts: job?.attemptsMade,
        message: error.message,
      });
      if (!job || job.attemptsMade < Number(job.opts.attempts ?? 1)) return;
      void deadLetterQueue
        .add(
          job.name,
          {
            ...job.data,
            failure: { message: error.message, attempts: job.attemptsMade },
          },
          { jobId: `dlq_${String(job.id)}_${job.attemptsMade}` },
        )
        .then(() => {
          metrics.deadLettered += 1;
          options.onLog?.({
            level: 'warn',
            event: 'job.dead_lettered',
            jobId: job.id,
            jobName: job.name,
          });
        })
        .catch((dlqError) =>
          options.onError?.(dlqError instanceof Error ? dlqError : new Error(String(dlqError))),
        );
    });
    worker.on('error', (error) => options.onError?.(error));
  };

  return {
    kind: 'bullmq' as const,
    async enqueue(name, payload, context = {}) {
      const requestedJobId = context.jobId ?? context.idempotencyKey ?? randomUUID();
      const bullJobId = `${name.replace(/[^A-Za-z0-9_-]/g, '_')}_${requestedJobId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
      const envelope = buildEnvelope(name, payload, { ...context, jobId: bullJobId });
      const jobOptions: JobsOptions = {
        attempts: context.attempts ?? 3,
        jobId: bullJobId,
      };
      const job = await queue.add(name, envelope, jobOptions);
      metrics.enqueued += 1;
      options.onLog?.({
        level: 'info',
        event: 'job.enqueued',
        jobId: job.id,
        jobName: name,
        workspaceId: envelope.workspaceId,
      });
      return fromBullJob(job as Job<QueueJobEnvelope<typeof name>, unknown, typeof name>);
    },
    process(name, handler) {
      handlers.set(name, handler);
      ensureWorker();
    },
    async drain() {
      await queue.waitUntilReady();
      await worker?.waitUntilReady();
    },
    async getStatus(jobId) {
      const job = await queue.getJob(jobId);
      if (job) {
        return {
          id: String(job.id),
          name: job.name as QueueJobName,
          state: await job.getState(),
          attemptsMade: job.attemptsMade,
          failedReason: job.failedReason ?? null,
          envelope: job.data,
        };
      }
      const deadLetterJob = await deadLetterQueue.getJob(jobId);
      if (!deadLetterJob) return null;
      return {
        id: String(deadLetterJob.id),
        name: deadLetterJob.name as QueueJobName,
        state: 'dead-lettered',
        attemptsMade: deadLetterJob.data.failure?.attempts ?? 0,
        failedReason: deadLetterJob.data.failure?.message ?? null,
        envelope: deadLetterJob.data,
      };
    },
    async replay(jobId) {
      const deadLetterJob = await deadLetterQueue.getJob(jobId);
      const sourceJob = await queue.getJob(jobId);
      if (sourceJob) {
        const state = await sourceJob.getState();
        if (state === 'failed') {
          await sourceJob.retry('failed');
          return fromBullJob(
            sourceJob as Job<QueueJobEnvelope<QueueJobName>, unknown, QueueJobName>,
          );
        }
      }
      if (!deadLetterJob) return null;
      const envelope = buildEnvelope(
        deadLetterJob.name as QueueJobName,
        deadLetterJob.data.payload,
        {
          workspaceId: deadLetterJob.data.workspaceId,
          branchId: deadLetterJob.data.branchId,
          actorId: deadLetterJob.data.actor.userId,
          requestId: deadLetterJob.data.actor.requestId,
          source: 'replay',
          idempotencyKey: `${deadLetterJob.data.idempotencyKey}:replay:${Date.now()}`,
        },
      );
      const replayed = await queue.add(deadLetterJob.name, envelope, {
        attempts: 3,
        jobId: envelope.jobId,
      });
      metrics.enqueued += 1;
      options.onLog?.({
        level: 'info',
        event: 'job.replayed',
        jobId: replayed.id,
        originalJobId: jobId,
        jobName: replayed.name,
        workspaceId: envelope.workspaceId,
      });
      return fromBullJob(replayed as Job<QueueJobEnvelope<QueueJobName>, unknown, QueueJobName>);
    },
    getMetrics() {
      return { ...metrics };
    },
    async close() {
      if (closed) return;
      closed = true;
      await worker?.close();
      await queue.close();
      await deadLetterQueue.close();
    },
  };
}

export const queueJobCatalog = {
  sessionCleanup: 'session.cleanup',
  uploadCleanup: 'upload.cleanup',
  reportExport: 'report.export',
  lowStockAlert: 'stock.low_alert',
  paymentPostprocess: 'payment.postprocess',
  storageOrphanCleanup: 'storage.orphan_cleanup',
  aiRetention: 'ai.retention',
} as const;
