import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';

const PROVIDER = 'SAPO';

type DbClient = Record<string, any>;

@Injectable()
export class SapoReconciliationService {
  constructor(private readonly db: DatabaseService) {}

  async reconcileMappings(workspaceId: string) {
    const scopedWorkspaceId = this.requireWorkspaceId(workspaceId);
    const maps = await (this.db as DbClient)['externalEntityMap'].findMany({
      where: { workspaceId: scopedWorkspaceId, provider: PROVIDER },
      orderBy: { updatedAt: 'desc' },
    });
    let conflicts = 0;

    for (const map of maps) {
      const exists = await this.localRecordExists(map.entityType, map.localId);
      if (exists) continue;

      conflicts += 1;
      await (this.db as DbClient)['externalSyncConflict'].create({
        data: {
          workspaceId: scopedWorkspaceId,
          provider: PROVIDER,
          entityType: map.entityType,
          externalId: map.externalId,
          reason: 'LOCAL_RECORD_MISSING',
          details: {
            localId: map.localId,
            syncStatus: map.syncStatus,
          },
          status: 'OPEN',
        },
      });
    }

    return { checked: maps.length, conflicts };
  }

  private async localRecordExists(entityType: string, localId: string) {
    const model = this.resolveLocalModel(entityType);
    if (!model) return true;
    const record = await model.findUnique({ where: { id: localId }, select: { id: true } });
    return Boolean(record);
  }

  private resolveLocalModel(entityType: string) {
    const db = this.db as DbClient;
    switch (entityType) {
      case 'LOCATION':
        return db['branch'];
      case 'PRODUCT':
        return db['product'];
      case 'VARIANT':
        return db['productVariant'];
      case 'ORDER':
        return db['order'];
      default:
        return null;
    }
  }

  private requireWorkspaceId(workspaceId: string | null | undefined): string {
    const normalized = workspaceId?.trim();
    if (!normalized) throw new Error('Workspace context is required for Sapo reconciliation');
    return normalized;
  }
}
