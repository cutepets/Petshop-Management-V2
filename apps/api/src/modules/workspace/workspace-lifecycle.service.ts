import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type {
  WorkspaceDeletionRequestDto,
  WorkspaceLifecycleActor,
} from './workspace-lifecycle.types.js';

type CountDefinition = {
  key: string;
  label: string;
  delegate: string;
  where: (workspaceId: string) => Record<string, unknown>;
};

const WORKSPACE_DATASETS: CountDefinition[] = [
  {
    key: 'branches',
    label: 'Branches',
    delegate: 'branch',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'customers',
    label: 'Customers',
    delegate: 'customer',
    where: (workspaceId) => ({ workspaceId }),
  },
  { key: 'pets', label: 'Pets', delegate: 'pet', where: (workspaceId) => ({ workspaceId }) },
  {
    key: 'products',
    label: 'Products',
    delegate: 'product',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'services',
    label: 'Services',
    delegate: 'service',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    delegate: 'supplier',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'orders',
    label: 'Orders',
    delegate: 'order',
    where: (workspaceId) => ({ branch: { workspaceId } }),
  },
  {
    key: 'groomingSessions',
    label: 'Grooming sessions',
    delegate: 'groomingSession',
    where: (workspaceId) => ({ branch: { workspaceId } }),
  },
  {
    key: 'hotelStays',
    label: 'Hotel stays',
    delegate: 'hotelStay',
    where: (workspaceId) => ({ branch: { workspaceId } }),
  },
  {
    key: 'stockReceipts',
    label: 'Stock receipts',
    delegate: 'stockReceipt',
    where: (workspaceId) => ({ branch: { workspaceId } }),
  },
  {
    key: 'transactions',
    label: 'Transactions',
    delegate: 'transaction',
    where: (workspaceId) => ({ branch: { workspaceId } }),
  },
  {
    key: 'storedAssets',
    label: 'Stored assets',
    delegate: 'storedAsset',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'aiConversations',
    label: 'AI conversations',
    delegate: 'aiConversation',
    where: (workspaceId) => ({ workspaceId }),
  },
  { key: 'aiRuns', label: 'AI runs', delegate: 'aiRun', where: (workspaceId) => ({ workspaceId }) },
  {
    key: 'externalConnections',
    label: 'External connections',
    delegate: 'externalConnection',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'externalEntityMaps',
    label: 'External entity maps',
    delegate: 'externalEntityMap',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'externalSyncEvents',
    label: 'External sync events',
    delegate: 'externalSyncEvent',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'externalSyncConflicts',
    label: 'External sync conflicts',
    delegate: 'externalSyncConflict',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'workspaceInvites',
    label: 'Workspace invites',
    delegate: 'workspaceInvite',
    where: (workspaceId) => ({ workspaceId }),
  },
  {
    key: 'activityLogs',
    label: 'Activity logs',
    delegate: 'activityLog',
    where: (workspaceId) => ({ workspaceId }),
  },
];

const DEFAULT_RETENTION_DAYS = 30;

@Injectable()
export class WorkspaceLifecycleService {
  constructor(private readonly db: DatabaseService) {}

  private retentionDays() {
    const configured = Number(
      process.env['WORKSPACE_DELETION_RETENTION_DAYS'] ?? DEFAULT_RETENTION_DAYS,
    );
    return Number.isInteger(configured) && configured >= 1 && configured <= 3650
      ? configured
      : DEFAULT_RETENTION_DAYS;
  }

  private async getWorkspace(workspaceId: string) {
    const workspace = await this.db.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, slug: true, name: true, status: true, plan: true, createdAt: true },
    });
    if (!workspace) throw new NotFoundException('Workspace not found');
    return workspace;
  }

  private async assertOwnerOrAdmin(actor: WorkspaceLifecycleActor) {
    const membership = await (this.db as any).workspaceMembership.findFirst({
      where: { workspaceId: actor.workspaceId, userId: actor.userId, status: 'ACTIVE' },
      select: { isOwner: true, role: { select: { code: true } } },
    });

    if (
      !membership ||
      (!membership.isOwner &&
        !['ADMIN', 'SUPER_ADMIN'].includes(membership.role?.code ?? actor.workspaceRole))
    ) {
      throw new ForbiddenException(
        'Only the workspace owner or administrator can manage workspace deletion',
      );
    }
  }

  private async countWorkspaceData(workspaceId: string) {
    const db = this.db as any;
    const counts = await Promise.all(
      WORKSPACE_DATASETS.map(async (definition) => {
        const delegate = db[definition.delegate];
        if (!delegate?.count) return { key: definition.key, label: definition.label, count: null };
        return {
          key: definition.key,
          label: definition.label,
          count: await delegate.count({ where: definition.where(workspaceId) }),
        };
      }),
    );

    const [memberships, refreshTokens] = await Promise.all([
      db.workspaceMembership.count({ where: { workspaceId } }),
      db.refreshToken.count({ where: { workspaceId } }),
    ]);

    return [
      { key: 'memberships', label: 'Workspace memberships', count: memberships },
      { key: 'refreshTokens', label: 'Active refresh tokens', count: refreshTokens },
      ...counts,
    ];
  }

  async preview(actor: WorkspaceLifecycleActor) {
    const workspace = await this.getWorkspace(actor.workspaceId);
    return {
      success: true,
      data: {
        workspace,
        dryRun: true,
        retentionDays: this.retentionDays(),
        deletionMode: 'soft-delete-request',
        counts: await this.countWorkspaceData(actor.workspaceId),
        notes: [
          'No data is changed by this preview.',
          'Binary files and external provider data require a separate retention worker and provider-specific cleanup.',
          'Workspace deletion remains reversible until the retention window is completed.',
        ],
      },
    };
  }

  async requestDeletion(actor: WorkspaceLifecycleActor, dto: WorkspaceDeletionRequestDto) {
    const preview = await this.preview(actor);
    if (dto.dryRun !== false) {
      return preview;
    }

    await this.assertOwnerOrAdmin(actor);
    const workspace = preview.data.workspace;
    if (dto.confirmation?.trim() !== workspace.slug) {
      throw new BadRequestException('Confirmation must match the workspace slug');
    }

    if (workspace.status === 'DELETION_PENDING') {
      return {
        ...preview,
        data: {
          ...preview.data,
          dryRun: false,
          alreadyRequested: true,
          requestedAt: null,
        },
      };
    }

    const requestedAt = new Date();
    const retentionDays = this.retentionDays();
    const purgeAfter = new Date(requestedAt.getTime() + retentionDays * 86_400_000);

    await this.db.$transaction(async (tx) => {
      await tx.workspace.update({
        where: { id: actor.workspaceId },
        data: { status: 'DELETION_PENDING' },
      });
      await tx.refreshToken.deleteMany({ where: { workspaceId: actor.workspaceId } });
      await tx.activityLog.create({
        data: {
          userId: actor.userId,
          workspaceId: actor.workspaceId,
          action: 'WORKSPACE_DELETION_REQUESTED',
          target: 'workspace',
          targetId: actor.workspaceId,
          details: {
            dryRun: false,
            retentionDays,
            purgeAfter: purgeAfter.toISOString(),
            counts: preview.data.counts,
          },
        },
      });
    });

    return {
      success: true,
      data: {
        workspace: { ...workspace, status: 'DELETION_PENDING' },
        dryRun: false,
        requestedAt: requestedAt.toISOString(),
        purgeAfter: purgeAfter.toISOString(),
        retentionDays,
        nextStep:
          'Run the retention worker after the purgeAfter timestamp and after a verified backup/restore drill.',
      },
    };
  }
}
