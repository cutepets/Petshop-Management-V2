import { prisma } from '@petshop/database';
import type { QueueJob, QueueJobName } from '@petshop/queue';
import { unlink } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

export class WorkerJobExecutor {
  async assertTenantScope(job: QueueJob) {
    const { workspaceId, branchId, actor } = job.envelope;
    if (workspaceId === 'system') return;

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true },
    });
    if (!workspace) throw new Error(`Queue workspace ${workspaceId} does not exist`);

    if (branchId) {
      const branch = await prisma.branch.findFirst({
        where: { id: branchId, workspaceId },
        select: { id: true },
      });
      if (!branch) throw new Error(`Queue branch ${branchId} is outside workspace ${workspaceId}`);
    }

    if (actor.userId) {
      const membership = await prisma.workspaceMembership.findFirst({
        where: { workspaceId, userId: actor.userId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!membership)
        throw new Error(`Queue actor ${actor.userId} is not active in workspace ${workspaceId}`);
    }
  }

  async execute(job: QueueJob) {
    await this.assertTenantScope(job);

    switch (job.name) {
      case 'session.cleanup':
        return this.cleanupSessions(job as QueueJob<'session.cleanup'>);
      case 'upload.cleanup':
        return this.cleanupUpload(job as QueueJob<'upload.cleanup'>);
      case 'report.export':
        return this.validateReportExport(job as QueueJob<'report.export'>);
      case 'stock.low_alert':
        return this.validateLowStock(job as QueueJob<'stock.low_alert'>);
      case 'payment.postprocess':
        return this.validatePaymentPostprocess(job as QueueJob<'payment.postprocess'>);
      case 'storage.orphan_cleanup':
        return this.cleanupOrphanedUploads(job as QueueJob<'storage.orphan_cleanup'>);
      case 'ai.retention':
        return this.cleanupAiRetention(job as QueueJob<'ai.retention'>);
    }
  }

  async checkReadiness() {
    await prisma.$queryRaw`SELECT 1`;
  }

  private async cleanupSessions(job: QueueJob<'session.cleanup'>) {
    const olderThan = job.payload.olderThan ? new Date(job.payload.olderThan) : new Date();
    const result = await prisma.refreshToken.deleteMany({
      where: {
        ...(job.envelope.workspaceId === 'system' ? {} : { workspaceId: job.envelope.workspaceId }),
        ...(job.payload.sessionId ? { sessionId: job.payload.sessionId } : {}),
        ...(job.payload.userId ? { userId: job.payload.userId } : {}),
        expiresAt: { lt: Number.isNaN(olderThan.getTime()) ? new Date() : olderThan },
      },
    });
    return { deleted: result.count };
  }

  private async cleanupUpload(job: QueueJob<'upload.cleanup'>) {
    if (job.envelope.workspaceId === 'system') return { skipped: true, reason: 'system-scope' };

    const asset = await prisma.storedAsset.findFirst({
      where: { url: job.payload.url, workspaceId: job.envelope.workspaceId, deletedAt: null },
      select: { id: true, provider: true, storageKey: true },
    });
    if (!asset) return { skipped: true, reason: 'asset-not-found' };

    const referenceCount = await prisma.storedAssetReference.count({
      where: { assetId: asset.id },
    });
    if (referenceCount > 0)
      return { skipped: true, reason: 'asset-still-referenced', referenceCount };

    if (asset.provider === 'LOCAL' && asset.storageKey) {
      const root = resolve(process.cwd(), 'uploads');
      const absolutePath = resolve(root, asset.storageKey);
      const relativePath = relative(root, absolutePath);
      if (
        absolutePath === root ||
        relativePath.startsWith('..') ||
        isAbsolute(relativePath) ||
        isAbsolute(asset.storageKey)
      ) {
        throw new Error('Refusing to delete a storage path outside uploads');
      }
      await unlink(absolutePath).catch(() => undefined);
    }

    await prisma.storedAsset.update({
      where: { id: asset.id },
      data: { status: 'DELETED', deletedAt: new Date(), referenceCount: 0 },
    });
    return { deleted: true, assetId: asset.id };
  }

  private async validateReportExport(job: QueueJob<'report.export'>) {
    if (!job.payload.reportType.trim()) throw new Error('Report type is required');
    return { accepted: true, reportType: job.payload.reportType };
  }

  private async validateLowStock(job: QueueJob<'stock.low_alert'>) {
    const product = await prisma.product.findFirst({
      where: { id: job.payload.productId, workspaceId: job.envelope.workspaceId },
      select: { id: true },
    });
    if (!product)
      throw new Error(`Low-stock product is outside workspace ${job.envelope.workspaceId}`);
    return { accepted: true, productId: product.id, branchId: job.payload.branchId };
  }

  private async validatePaymentPostprocess(job: QueueJob<'payment.postprocess'>) {
    const intent = await prisma.paymentIntent.findFirst({
      where: {
        id: job.payload.paymentId,
        ...(job.envelope.workspaceId === 'system'
          ? {}
          : { branch: { workspaceId: job.envelope.workspaceId } }),
      },
      select: { id: true, status: true },
    });
    if (!intent) throw new Error(`Payment intent is outside workspace ${job.envelope.workspaceId}`);
    return { accepted: true, paymentId: intent.id, status: intent.status };
  }

  private async cleanupOrphanedUploads(job: QueueJob<'storage.orphan_cleanup'>) {
    const retentionDays = Math.max(0, Number(job.payload.retentionDays ?? 30));
    const limit = Math.min(500, Math.max(1, Number(job.payload.limit ?? 100)));
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const assets = await prisma.storedAsset.findMany({
      where: {
        status: 'ORPHANED',
        orphanedAt: { lte: cutoff },
        deletedAt: null,
        ...(job.envelope.workspaceId === 'system' ? {} : { workspaceId: job.envelope.workspaceId }),
      },
      take: limit,
      select: { id: true, provider: true, storageKey: true },
    });
    let deleted = 0;
    for (const asset of assets) {
      if (asset.provider === 'LOCAL' && asset.storageKey) {
        const root = resolve(process.cwd(), 'uploads');
        const absolutePath = resolve(root, asset.storageKey);
        const relativePath = relative(root, absolutePath);
        if (
          absolutePath === root ||
          relativePath.startsWith('..') ||
          isAbsolute(relativePath) ||
          isAbsolute(asset.storageKey)
        ) {
          throw new Error('Refusing to delete a storage path outside uploads');
        }
        await unlink(absolutePath).catch(() => undefined);
      }
      await prisma.storedAsset.update({
        where: { id: asset.id },
        data: { status: 'DELETED', deletedAt: new Date(), referenceCount: 0 },
      });
      deleted += 1;
    }
    return { scanned: assets.length, deleted };
  }

  private async cleanupAiRetention(job: QueueJob<'ai.retention'>) {
    const retentionDays = Math.max(1, Number(job.payload.retentionDays ?? 90));
    const limit = Math.min(5000, Math.max(1, Number(job.payload.limit ?? 1000)));
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const scope =
      job.envelope.workspaceId === 'system' ? {} : { workspaceId: job.envelope.workspaceId };
    const runs = await prisma.aiRun.findMany({
      where: { ...scope, createdAt: { lt: cutoff } },
      take: limit,
      select: { id: true },
    });
    const runResult =
      runs.length > 0
        ? await prisma.aiRun.deleteMany({ where: { id: { in: runs.map((run) => run.id) } } })
        : { count: 0 };
    const conversations = await prisma.aiConversation.findMany({
      where: { ...scope, updatedAt: { lt: cutoff } },
      take: limit,
      select: { id: true },
    });
    const conversationResult =
      conversations.length > 0
        ? await prisma.aiConversation.deleteMany({
            where: { id: { in: conversations.map((conversation) => conversation.id) } },
          })
        : { count: 0 };
    return {
      cutoff: cutoff.toISOString(),
      runsDeleted: runResult.count,
      conversationsDeleted: conversationResult.count,
    };
  }
}

export function isQueueJobName(value: string): value is QueueJobName {
  return [
    'session.cleanup',
    'upload.cleanup',
    'report.export',
    'stock.low_alert',
    'payment.postprocess',
    'storage.orphan_cleanup',
    'ai.retention',
  ].includes(value);
}
