import { createServer, type Server } from 'node:http';
import { prisma } from '@petshop/database';
import {
  createBullMqQueueRuntime,
  queueJobCatalog,
  type QueueJob,
  type QueueJobName,
} from '@petshop/queue';
import { WorkerJobExecutor } from './job-executor.js';

const redisUrl = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
const workerPort = Number(process.env['WORKER_PORT'] ?? 3002);
const executor = new WorkerJobExecutor();
const runtime = createBullMqQueueRuntime(redisUrl, {
  workerName: process.env['WORKER_NAME'] ?? 'petshop-worker',
  onError: (error) =>
    console.error(
      JSON.stringify({ level: 'error', component: 'queue-worker', message: error.message }),
    ),
  onLog: (event) => console.log(JSON.stringify({ component: 'queue-worker', ...event })),
});

async function execute(job: QueueJob<QueueJobName>) {
  const result = await executor.execute(job);
  console.log(
    JSON.stringify({
      level: 'info',
      component: 'queue-worker',
      event: 'job.use_case_completed',
      jobId: job.id,
      jobName: job.name,
      workspaceId: job.envelope.workspaceId,
      result,
    }),
  );
}

runtime.process(queueJobCatalog.sessionCleanup, execute);
runtime.process(queueJobCatalog.uploadCleanup, execute);
runtime.process(queueJobCatalog.reportExport, execute);
runtime.process(queueJobCatalog.lowStockAlert, execute);
runtime.process(queueJobCatalog.paymentPostprocess, execute);
runtime.process(queueJobCatalog.storageOrphanCleanup, execute);
runtime.process(queueJobCatalog.aiRetention, execute);

const cleanupTimer = setInterval(
  () => {
    void runtime
      .enqueue(
        queueJobCatalog.storageOrphanCleanup,
        { retentionDays: 30, limit: 100 },
        {
          workspaceId: 'system',
          source: 'worker',
          idempotencyKey: `storage-orphan-cleanup:${new Date().toISOString().slice(0, 10)}`,
        },
      )
      .catch((error) =>
        console.error(
          JSON.stringify({
            level: 'error',
            component: 'queue-worker',
            event: 'scheduler.enqueue_failed',
            message: error instanceof Error ? error.message : String(error),
          }),
        ),
      );
    void runtime
      .enqueue(
        queueJobCatalog.aiRetention,
        { retentionDays: 90, limit: 1000 },
        {
          workspaceId: 'system',
          source: 'worker',
          idempotencyKey: `ai-retention:${new Date().toISOString().slice(0, 10)}`,
        },
      )
      .catch((error) =>
        console.error(
          JSON.stringify({
            level: 'error',
            component: 'queue-worker',
            event: 'scheduler.ai_retention_failed',
            message: error instanceof Error ? error.message : String(error),
          }),
        ),
      );
  },
  24 * 60 * 60 * 1000,
);
cleanupTimer.unref?.();

let ready = false;
const healthServer: Server = createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: 'ok', service: 'worker' }));
    return;
  }

  if (request.url === '/ready') {
    response.writeHead(ready ? 200 : 503, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({ status: ready ? 'ready' : 'starting', queue: runtime.getMetrics() }),
    );
    return;
  }

  response.writeHead(404);
  response.end();
});

async function start() {
  await runtime.drain();
  await executor.checkReadiness();
  await new Promise<void>((resolve, reject) => {
    healthServer.once('error', reject);
    healthServer.listen(workerPort, '0.0.0.0', () => resolve());
  });
  ready = true;
  await runtime.enqueue(
    queueJobCatalog.storageOrphanCleanup,
    { retentionDays: 30, limit: 100 },
    {
      workspaceId: 'system',
      source: 'worker',
      idempotencyKey: `storage-orphan-cleanup:${new Date().toISOString().slice(0, 10)}`,
    },
  );
  await runtime.enqueue(
    queueJobCatalog.aiRetention,
    { retentionDays: 90, limit: 1000 },
    {
      workspaceId: 'system',
      source: 'worker',
      idempotencyKey: `ai-retention:${new Date().toISOString().slice(0, 10)}`,
    },
  );
  console.log(
    JSON.stringify({
      level: 'info',
      component: 'queue-worker',
      status: 'started',
      port: workerPort,
      redisUrl: redisUrl.replace(/:\/\/.*@/, '://***@'),
    }),
  );
}

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  ready = false;
  console.log(
    JSON.stringify({ level: 'info', component: 'queue-worker', status: 'stopping', signal }),
  );
  await new Promise<void>((resolve) => healthServer.close(() => resolve()));
  clearInterval(cleanupTimer);
  await runtime.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

void start().catch(async (error) => {
  console.error(
    JSON.stringify({
      level: 'error',
      component: 'queue-worker',
      status: 'failed_to_start',
      message: error instanceof Error ? error.message : String(error),
    }),
  );
  await runtime.close().catch(() => undefined);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
