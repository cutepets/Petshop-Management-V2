import { ConflictException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';

type DbClient = Record<string, any>;

@Injectable()
export class SapoModePolicyService {
  constructor(private readonly db: DatabaseService) {}

  async assertLocalCatalogWriteAllowed(workspaceId: string) {
    const activeSapoConnection = await (this.db as DbClient)['externalConnection'].findFirst({
      where: {
        workspaceId: workspaceId.trim(),
        provider: 'SAPO',
        isActive: true,
        mode: 'SAPO_LINKED',
      },
      select: { id: true },
    });

    if (activeSapoConnection) {
      throw new ConflictException(
        'Sapo-linked mode is active. Update products, variants, and inventory in Sapo, then sync back to this app.',
      );
    }
  }
}
