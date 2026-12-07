import { vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { SapoModePolicyService } from './sapo-mode-policy.service.js';

describe('SapoModePolicyService', () => {
  it('allows local catalog writes when no active Sapo-linked connection exists', async () => {
    const db = {
      externalConnection: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new SapoModePolicyService(db as any);

    await expect(service.assertLocalCatalogWriteAllowed('workspace-a')).resolves.toBeUndefined();
  });

  it('blocks local catalog writes in Sapo-linked mode', async () => {
    const db = {
      externalConnection: {
        findFirst: vi.fn().mockResolvedValue({ mode: 'SAPO_LINKED' }),
      },
    };
    const service = new SapoModePolicyService(db as any);

    await expect(service.assertLocalCatalogWriteAllowed('workspace-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
